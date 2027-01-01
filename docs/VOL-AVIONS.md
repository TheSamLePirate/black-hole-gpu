# Apprendre à voler en avion — le cours, puis la référence

Ce document apprend à piloter les avions du jeu — le **F-35B / F-35C** et l'**A320** — à un humain au clavier comme à
un LLM qui pilote par `__bh`. La **partie I** est un cours progressif : les notions, la lecture des instruments, puis une
leçon par manœuvre (décoller, tenir un palier, virer, gérer l'énergie, atterrir, l'ILS, le STOVL, l'A320), chacune
avec son but, ses gestes au clavier, ses appels `__bh`, ses critères de réussite et les erreurs qui la font rater. La
**partie II** est la référence du code : modèles de vol, commandes, systèmes, définitions et limites.

Version illustrée (schémas, captures du cockpit et des écrans) : [apprendre-avions.html](apprendre-avions.html).
Pour le joueur, le manuel complet : [F35.fr.md](F35.fr.md) ; les manettes : [HOTAS.md](HOTAS.md) ; le cockpit :
[COCKPIT.md](COCKPIT.md) ; la base de connaissances de TARS : [aviation/](aviation/fr/basics.md) ; le plan de l'A320 :
[PLAN-A320.md](PLAN-A320.md). Pour les vaisseaux : [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md). Pour les tests :
[E2E-VOLS.md](E2E-VOLS.md).

*Rédigé le 6 novembre 2026 par lecture du code à `6d11d6b5` (aucun vol lancé pour l'écrire). Les chiffres des leçons
sont ceux des leçons du jeu (`src/game/lessons.ts`) et des constantes du code ; « calcul » = déduit des constantes,
non mesuré ; « doc » = affirmé par un document ou un test unitaire. Le code fait foi.*

---

# Partie I — Le cours

## Comment suivre ce cours

Chaque leçon a la même forme :

- **But** : ce qu'on sait faire à la fin.
- **À comprendre** : la notion qui explique les gestes.
- **Au clavier** : les touches, par **code physique** (noms QWERTY, AZERTY entre parenthèses). `W` désigne la touche
  en haut à gauche des lettres, `Z` sur un clavier français.
- **Par `__bh`** : les mêmes actions pour un LLM ou un test, dans la console du navigateur ou par `app.js(…)`.
- **Réussi quand** : des chiffres à lire, au HUD ou par `__bh`.
- **Erreurs** : celles qui font rater la manœuvre, avec leur correction.

**Pour un LLM**, la méthode est une boucle « lire, agir, avancer, vérifier » :

```js
// dans la page (console, ou app.js d'un test) — un pas = 1/30 s de vol
__bh.freeze(true);                            // la boucle du jeu n'avance plus seule : c'est vous qui avancez
const c = __bh.camera, lire = () => ({
  altMer: Math.round(c.geoNow().alt),                                  // m au-dessus de la mer
  sol: Math.round(__bh.sys.heightOverGround("earth", __bh.fleet.pose(__bh.fleet.active, __bh.time()).X, __bh.time())),
  vitesse: Math.round(c.airFlight.last?.speed ?? 0),                   // m/s, vitesse air
  vz: +(c.geoNow().vs).toFixed(1),                                     // m/s
  inclinaison: Math.round((c.attitudeNow().bank ?? 0) * 57.3),          // °
  assiette: Math.round((c.attitudeNow().pitch ?? 0) * 57.3),           // °
  poussée: +c.pilot.engineNow.toFixed(2), panne: c.airFlight.failure,
});
for (let i = 0; i < 30 * 10; i++) __bh.step(1 / 30);                  // 10 s de vol
lire();
```

Toute la leçon tient alors dans **un seul appel** (gel, pas fixes, sortie dès que c'est réussi ou raté), comme le
font les tests ([E2E-VOLS.md](E2E-VOLS.md) §3.2). Un LLM pilote par les maintiens et les autopilotes, ou en
remplaçant `c.pilotInput` (le manche) pour un geste précis (leçon 3).

### Les conventions (à connaître avant la première leçon)

| Sujet | Convention |
|---|---|
| Latitude, longitude | **degrés** géodésiques WGS84, longitude est positive (`geoNow()`, `flyAt`, `glideTo`…) |
| Caps | tous **vrais** (le jeu n'a pas de déclinaison magnétique ; le ND de l'A320 affiche TRU). `flyAt(…, capDeg)` et les tableaux du cours : degrés ; `jetModes.hdg`, `attitudeNow().heading` (de −π à π), `geoNow().track` (de 0 à 2π) : **radians** depuis le nord, sens horaire |
| Inclinaison, assiette | `attitudeNow().bank` en radians, **positive à droite** ; `pitch` positive nez haut |
| Vitesses | `airFlight.last.speed` et `jetModes.spd` (`apSet({ spd })`) : **vitesse vraie par rapport à l'air**, m/s ; `geoNow().gs` : vitesse sol ; le casque l'affiche en m/s (en unités impériales il écrit « KCAS » mais montre la même vitesse vraie). L'A320 parle en nœuds et ses « IAS » sont des vitesses équivalentes |
| Altitudes | `geoNow().alt`, `jetModes.alt`, `apSet({ alt })` : m **au-dessus de la mer** ; hauteur sol : `__bh.sys.heightOverGround` — celle du **point de référence** de l'avion, 1,08 m au-dessus des roues pour le F-35, 1,59 m pour l'A320 |
| Le manche par code | `c.pilotInput = (pad) => ({ ...c.__input(pad), pitch, roll, yaw, throttle })` : chaque champ dans **[−1, 1]** ; `pitch` + = cabrer, `roll` + = à droite, `yaw` + = nez à droite ; `throttle` est un **débit** (+1 = la manette monte de 0,6/s) ; pour la fixer, écrire `c.pilot.throttle` |
| Les touches | **tout ou rien** (±1) : une touche est un manche **à fond** (S = 7 g en l'air). « Doucement » veut dire **par petites pressions**, ou **Verr. Maj** (commandes de précision : le manche ×0,25 — 2,5 g au lieu de 7 —, la manette à 0,15/s). Maintenir **⇧** seule (ou avec les touches de vol) fait monter la manette, au bout de 0,1 s ; tenue pour un raccourci (⇧P, ⇧V, ⇧L…), ou **Alt** avec la molette (la focale), elles **ne touchent pas** la manette jusqu'à ce qu'on les lâche (depuis le 13 nov. 2026 : avant, ⇧P au roulage relâchait les freins, ⇧V à quai désamarrait) |
| Le temps | page gelée (`__bh.freeze(true)`), `__bh.step(1/30)` avance 1/30 s ; l'image continue d'être dessinée ; pour laisser passer une image dans un appel `async` : `await new Promise((r) => requestAnimationFrame(r))` |
| Les sites | `lineUp`, `glideTo` reconnaissent les sites du jeu par un morceau de leur nom : « Edwards Air Force Base », « Kennedy Space Center, Shuttle Landing Facility », « Paris – Le Bourget » (tiret long), « Kourou », « Baikonur », « Tanegashima », « Woomera » ; les codes OACI des sites du jeu (KEDW, LFPB…) marchent toujours ; ceux des autres aérodromes une fois leur tuile chargée |

**Après un crash** (taux de chute au-delà de 4,5 m/s, rupture, collision) : en solo **le jeu se met en pause** et
affiche l'écran de perte — « **Reprendre N s plus tôt** » (depuis le 13 nov. 2026 : un point gardé toutes les 10 s de
vol stable sous 2,5 g, le plus récent d'au moins 15 s ; « Reprendre avant la rentrée » pour un vaisseau entré dans l'air ;
seulement le vol et l'appareil perdus — un nouveau placement, une scène, un chargement les oublient ; e2e
`resume-point`), « **Continuer sans dégâts** » (pour ce vol seulement : le réglage `damage` gardé, les dégâts revenus au vol suivant — depuis le 13 nov. 2026, choix de Sam, audit FX-20 ; avant, le réglage coupé pour de bon ; le temps relancé), « **Recommencer la scène** ».
**F5 / F9** (sauvegarde et chargement rapides) rendent aussi l'état de l'avion : carburant, train, volets, aérofreins,
poussée, maintiens ALT/HDG/A/T et postcombustion, STOVL (e2e `aircraft-save`) ; **de l'A320 au sol, l'état de départ de ses
systèmes** — froid et sombre, l'APU, prêt (moteurs en marche) — rendu tel que sauvegardé, non celui de la préférence « Départ de l'A320 »
(depuis le 15 nov. 2026, e2e `parcours-reprise`) ; pas le détail de ses systèmes (ni FMGC, MCDU, pannes armées), ni une formation, une interception, un ravitaillement, un ILS ou un appontage en cours ; une
mission, un combat ou un défi en cours ne reprend pas — la sauvegarde et le chargement le disent. Vérifié en jeu
(e2e `apprendre-avions`). Par code : un nouveau placement (`lineUp`, `flyAt`…) efface la panne
(`airFlight.failure`) mais ne ferme **ni l'écran de perte ni la pause** : cliquer un de ses boutons
(`.craft-lost button` — depuis la console, `document.querySelector(".craft-lost button").click()` suffit ; un
test e2e clique « en vrai » pour prouver qu'aucun calque ne le cache). « Reprendre » n'existe qu'après une
rentrée atmosphérique ; `pause(false)` sans nouveau placement repart dans l'épave, la panne toujours là. Pour s'entraîner sans casse :
`__bh.settings.damage = false`.

## Leçon 0 — Monter dans l'avion, choisir son aide

**But** : être en vol ou aligné sur une piste, avec l'aide qui convient.

**Au clavier**
- Hors vol, **Tab maintenu** ouvre la roue : **Voler en F-35**. En vol d'avion : Tab › Navigation › **Préparer un
  vol** (un aérodrome, un départ — aligné sur la piste, en finale à 15 km et 900 m, ou en croisière à 40 km et
  6 000 m —, l'heure, la météo, le carburant, un plan de vol), puis **Voler**.
- Réglages › Jeu › F-35 › **Assistance** (par défaut : **Réaliste**) : commencez en **Assisté** (gaz automatiques, incidence limitée à 20°,
  protection du sol toujours active), passez en **Réaliste** (le vrai F-35) quand les leçons 1 à 6 sont acquises. Le
  niveau **Débutant** fait voler l'avion vers un anneau cyan déplacé au manche.
- **V** change de vue : la vue **cockpit** (le casque) est celle du pilote ; les vues extérieures aident à comprendre
  l'attitude. Seules les vues de l'appareil défilent : celles de l'A320 (hublot, train, haut de la dérive) sur l'A320 seul
  (avant le 13 nov. 2026, sur tous — audit FX-08). **Échap** met en pause (Espace aussi, hors combat).
- **⇧X** ramène toujours au vol stable : ailes à plat, légère montée (6°), puis altitude, cap et vitesse tenus (au
  moins 150 m/s). Toute touche de tangage ou de roulis l'annule. C'est le bouton « je suis perdu » ; par code :
  `__bh.camera.recoverStart()`.
- **Un seul automatisme vole l'avion à la fois : le dernier ordre gagne** (depuis le 8 déc. 2026, décision D1). Engager
  l'approche ILS, l'appontage, les brins, la catapulte, le décollage court, la course au décollage, le ravitaillement, une
  formation, une interception, l'autopilote de guerre, une figure de voltige, l'orbite, l'attente, le break ou **⇧X** coupe
  tous les autres. Deux exceptions voulues : le rendez-vous du ravitaillement est une interception de son propre ravitailleur,
  et l'autopilote de guerre reste engagé pendant l'approche qu'il vole lui-même pour se poser. Sur l'A320, les automatismes
  propres au F-35 sont refusés, chacun avec ses mots (« Orbite : celle du F-35… », « Attente : celle de l'A320 est celle de son
  MCDU… ») ; **chaque version du F-35 a ses automatismes de porte-avions** (depuis le 8 déc. 2026, V4) : les brins et la catapulte
  au F-35C, l'appontage vertical et le décollage court au F-35B (« … : réservé au F-35C »). **Après l'éjection**, tout ordre est
  refusé avant de rien changer (la catapulte ne replace plus l'avion abandonné sur sa navette). **⌫** coupe tout.
- **F6** : TARS. Il répond aux questions de pilotage et peut voler une démonstration (leçon 11).

**Par `__bh`**

```js
__bh.settings.vessel = "f35";                         // ou "a320"
// page non gelée : attendre __bh.fleet.active === "f35" (le changement se fait au pas de vol suivant)
// page gelée : quelques pas, puis vérifier
for (let i = 0; i < 5; i++) __bh.step(1 / 30);
__bh.fleet.active;                                    // "f35" — l'avion est alors aligné sur la piste la plus proche
__bh.game.lineUp("Edwards");                          // ou sur une piste choisie (le bout en service, face au vent)
__bh.settings.shipMount = "cockpit"; __bh.refresh(); __bh.camera.viewReset();
```

Réglages utiles : `f35Assist` (`"manual"`, `"realistic"`, `"assisted"`, `"beginner"`), `f35Variant` (`"B"`, `"C"`),
`damage` (faux : les limites deviennent des alarmes), `wind` (0 calme … 3 fort), `f35InfiniteFuel`.

## Leçon 1 — Ce qui fait voler un avion

**À comprendre**

- **Quatre forces.** La **portance** (perpendiculaire à la trajectoire, produite par l'aile), le **poids**, la
  **poussée** du moteur, la **traînée** de l'air. En palier stable, portance = poids et poussée = traînée.
- **La portance croît avec le carré de la vitesse et avec l'incidence** (l'angle α entre l'aile et l'air qui arrive).
  Plus lent, il faut plus d'incidence pour porter le même poids — jusqu'au **décrochage**, où l'aile ne porte plus
  (pour le F-35 : aile décrochée vers 26°, mais le corps et les tables de haute incidence portent encore jusqu'à 35°
  et au-delà ; le jeu borne l'incidence à 50° en loi normale, 20° en assisté).
- **Trois axes.** Le **tangage** lève ou baisse le nez (W/S), le **roulis** incline les ailes (Q/E — A/E en AZERTY),
  le **lacet** tourne le nez à plat (A/D — Q/D). On vire avec le roulis, pas avec le lacet.
- **Le nez n'est pas la trajectoire.** Le **vecteur vitesse** (le petit avion du HUD, cercle à ailes) montre où va
  l'avion ; le nez est au-dessus, de l'incidence. On pilote le vecteur vitesse.
- **Le facteur de charge** (« g ») : la portance divisée par le poids. 1 g en palier, 2 g dans un virage à 60°
  d'inclinaison en palier. En loi normale, **le manche du F-35 commande un facteur de charge** : manche au neutre =
  1 g (l'avion garde sa trajectoire), tiré = jusqu'à +7 g, poussé = jusqu'à −3 g ; 4 g au plus train sorti.
- **L'énergie.** Vitesse et altitude s'échangent : monter coûte de la vitesse, descendre en rend. La poussée ajoute
  de l'énergie, la traînée en retire. Un avion lent et bas n'a plus de réserve : près du sol, **la vitesse, c'est la
  vie**.
- **Les hauteurs.** L'altitude affichée et tenue par l'autopilote est **au-dessus de la mer** ; la hauteur au-dessus
  du sol (AGL) est donnée par la radiosonde sous 1 500 m. La Terre du jeu est l'ellipsoïde WGS84 et la mer est sur le
  géoïde : un avion à 900 m au-dessus de la mer au-dessus de Paris est à ~850 m du sol.

## Leçon 2 — Lire le casque (HUD) du F-35

**But** : savoir où l'on va, à quelle vitesse et hauteur, et ce que fait l'automatisme, d'un coup d'œil.

![Le cockpit du F-35 : le casque (HUD) et l'écran panoramique](progress/f35/f5-cockpit.jpg)

| Ce qu'on voit | Ce que c'est |
|---|---|
| Le **vecteur vitesse** (cercle à ailes) | là où va l'avion ; sur l'horizon = palier (pas de trait d'horizon au HUD depuis le 16 nov. 2026 : à mi-chemin des barreaux +5 et −5, ou sur l'horizon réel) |
| L'**échelle de pente** | barreaux tous les 5° (pleins au-dessus de l'horizon, tiretés en dessous) ; réglage « Échelle de tangage » (`hudHorizon`) |
| La **bande de cap** en haut | le cap du nez (repère ambre), la route (vert), la cible, le point du plan de vol (magenta) |
| La **vitesse** (encadrée, à gauche) et l'**altitude** (encadrée, à droite) | en m/s et m par défaut (Réglages › Jeu › Aides du HUD › Unités) ; dessous : Mach, **G** (ambre au-delà de 5,6, rouge au-delà de 6,65), **α** (ambre au-delà de 35°), la vitesse verticale, la **hauteur radar** sous 1 500 m |
| Les **annonces** sous la bande de cap | les modes engagés : `ALT …`, `HDG …`, `A/T …`, `LNAV`, `VNAV`, `TF 150`, `ORBIT`… |
| `THR %` en bas à gauche | la manette ; ambre avec la postcombustion |
| Le carburant en bas à droite | kg ; ambre sous 20 % |
| Les **chevrons GCAS** | se referment quand le sol approche ; rouges et `AUTO GCAS — FLY UP` quand l'avion reprend la main |
| `DIRECT LAW` en ambre | la loi directe : plus de protection |

L'**écran panoramique** (PCD) sous le casque porte les pages tactiles (carte tactique, moteur, carburant, train…) ;
au combat, depuis le 2 déc. 2026 (W13d) : **ATK** (la carte d'attaque air-sol, ses couches par boutons ou par la roue
« Écrans »), **RWR** (les radars qui nous éclairent), **DAS** (les missiles sur nous, leur heure, leur temps restant),
**LINK** (la liaison 16), **TEAM** (les cibles données aux membres de l'équipe — aussi par la roue Flotte ▸ Cibles de
l'équipe et la fiche d'une piste sur la carte tactique) ; une seule sélection pour tous les écrans ; sans souris : F16 choisit un portail, F17 sa page, F15 + F14 le curseur
dessus (W14g) ; la touche GAZE de l'EOTS fait voir à travers l'avion (W14h) ; voir
[F35.fr.md](F35.fr.md) « Le cockpit et le casque ».

**Par `__bh`** : `c.geoNow()` (lat, lon, `alt` mer, `gs`, `track` en rad, `vs`), `c.airInfo()` (`speed` [m/s],
`mach`, `alpha`, `beta` [rad], `nz` [g], `stalled`, `aoaWarn`, `gear`, `flaps`…), `c.attitudeNow()` (rad),
`c.jetModes` (les maintiens engagés : `alt` [m mer], `hdg` [rad], `spd` [m/s], `null` = coupé), `c.pilot.throttle`
et `c.pilot.engineNow` (la manette et la poussée réelle), `__bh.fleet.fuel.f35` [kg]. **`airInfo()` n'a pas de
hauteur sol** : `__bh.sys.heightOverGround(…)` (voir « Comment suivre ce cours »).

## Leçon 3 — Décoller

**But** : quitter la piste dans l'axe, train rentré, en montée stable.

**À comprendre** : il faut assez de vitesse pour que l'aile porte l'avion à une incidence modeste. Le F-35 sec a un
rapport poussée/poids d'environ 0,59 : il accélère franchement, plus encore avec la postcombustion (×1,47). Doc :
décollage en 10,5 s (`tests/f35-envelope.test.ts`).

**Au clavier**
1. Aligné sur la piste (leçon 0). La manette à 0 freine toutes les roues.
2. **Z** (W en AZERTY) : plein gaz ; **⇧Z** (⇧W) : postcombustion si la piste est courte ou l'avion lourd (elle
   s'allume au sol aussi : seuls l'autopilote et l'auto-manette exigent d'être en l'air).
3. Tenir l'axe au **lacet** (A/D — Q/D), par petites touches : la roue avant suit le lacet.
4. Vers **70 m/s** (≈ 135 kt), **S par petites pressions** (ou Verr. Maj puis S) : le nez se lève ; viser **10 à
   12°** d'assiette.
5. Dès que la vitesse verticale est positive : **G** (train rentré, 8 s). Volets (P) rentrés s'ils étaient sortis.
   L'alarme « train rentré trop bas » ne sonne pas pendant la montée initiale : c'est le mode 4A d'un GPWS (train
   rentré, sous 150 m sol et 98 m/s, en descente), armé seulement une fois passé 457 m (1 500 ft) après le décollage
   (depuis le 16 nov. 2026 ; avant, elle sonnait sous 300 m et 150 m/s, même en montée ou en palier rapide).
6. Montée à 10–15° ; **⇧Z** (⇧W) éteint la postcombustion (elle s'éteint aussi d'elle-même dès que la manette passe sous
   95 % : Alt, X…).

**Par `__bh`** (la forme du test `f35-flight-ops`) :

```js
const c = __bh.camera;
c.__input ??= c.pilotInput.bind(c);
c.pilotInput = (pad) => {                                     // le manche : tiré à 0,8 au-dessus de 67 m/s au sol
  const i = c.__input(pad);
  return (c.rolling || c.ourLanded) && (c.airFlight.last?.speed ?? 0) > 67 ? { ...i, pitch: 0.8 } : i;
};
c.pilot.throttle = 1; c.jetToggle("ab");                      // plein gaz + postcombustion
for (let i = 0; i < 30 * 40 && (c.rolling || c.ourLanded); i++) __bh.step(1 / 30);
c.pilotInput = c.__input;                                     // le manche rendu
c.gearDown = false;                                           // train rentré
```

**Réussi quand** : `!c.rolling && !c.ourLanded`, vitesse verticale > 5 m/s, inclinaison < 5°, écart à l'axe faible.

**Erreurs**
- Tirer trop tôt : l'avion se lève trop lent, son incidence monte, il retombe. Attendre la vitesse.
- Tirer trop fort : la queue touche, ou l'avion part en cabré excessif ; 10–12°, pas plus.
- Oublier le train : il traîne et le HUD le rappelle.

**Ou bien U** (le décollage automatique, depuis le 11 novembre 2026) : aligné sur une piste, **U** met plein gaz et la
postcombustion, tient l'axe à la roue avant, fait la rotation à **67 m/s**, puis en l'air tient une montée d'environ
8 m/s (assiette 8 à 20°, ailes à plat dans l'axe), rentre le train ; passé **110 m/s et 100 m**, il rend la main aux
maintiens — **1 500 m au-dessus du terrain**, le cap de la piste, **210 m/s** à l'auto-manette, postcombustion coupée —
et le dit (« Airborne — gear up, climbing to … »). Le manche, la manette tirée ou U à nouveau l'arrêtent. L'Auto-GCAS
reste désarmé pendant ce décollage (comme sur le vrai, au décollage). Par code : `app.press("KeyU")` (la vraie touche),
ou `__bh.camera.runwayTakeoff()` (le même départ ; il rend un message, `null` hors du sol ou sans le F-35). Réussi
quand `c.rwyRun === null`, `c.gearDown === false` et `c.jetModes.alt` ≈ terrain + 1 500. Vérifié en jeu (e2e
`apprendre-avions`, 11 nov. ; revolé le 15 nov.) : en l'air en 10,8 s, assiette 20,1° au plus, l'axe à 0,3°, 1 348 m et 201 m/s à 45 s.
**Pendant ce décollage, l'altitude, le cap et la vitesse choisis sont armés** (depuis le 15 novembre 2026) : ils deviennent
les maintiens à sa fin, à la place des siens (« Altitude 2500 m armed — … — held at the take-off's end ») ; les touches
du pilote automatique y répondent que ses maintiens s'engagent à la fin. Avant, les choisir en montée engageait les
maintiens trop tôt : ils prenaient le manche du décollage pour celui du pilote et, lâchés, tenaient la hauteur du
moment — l'avion en palier à ~100 m et 210 m/s (e2e `takeoff-armed`, PLAN-J6 J6-1).
Près d'un porte-avions, U fait le décollage court ou la catapulte.

## Leçon 4 — Tenir un palier, virer, monter, descendre

**But** : les quatre gestes de base, à la main puis à l'autopilote. Ce sont les étapes de la leçon « Premier vol »
de l'école.

**À comprendre** : en loi normale, l'avion **garde la trajectoire qu'on lui laisse** (manche lâché = 1 g, pente et
inclinaison tenues). On pilote par petites impulsions, puis on lâche. **L'attitude d'abord, l'altitude suit.**

**Le manche et l'autopilote** : les maintiens du jet (', ⇧') **laissent passer le manche** — on vire ou on monte à la
main, et au lâcher le nouveau cap ou la nouvelle altitude est tenu ; mais avec le maintien de cap engagé, lâcher le
roulis fait **reprendre le cap du moment et remettre les ailes à plat**. (La règle « sans maintien » de la loi avion,
en partie II, concerne les maintiens d'attitude des vaisseaux, pas ceux du jet.) Pour voler vraiment à la main,
**couper l'autopilote avec '** ; **⌫** coupe tout, maintiens compris (altitude, cap, vitesse, postcombustion, NAV — vérifié
sur le vrai contrôleur par l'explorateur, FLT-2 ; avant le 8 déc. 2026 ce cours disait le contraire, à tort).

**En suivant un autre joueur** (une salle, 29 déc. 2026) : votre avion continue sans vous. Un pilote automatique engagé garde ses consignes ;
sinon il tient le cap, l'altitude et la vitesse du moment, passe au-dessus du relief ou fait demi-tour. **⇧K** le reprend là où il est arrivé, pilote
automatique encore engagé ; **⌫** le reprend et coupe tout. Les autres ordres sont refusés. Il ne se pose pas seul : le carburant est annoncé à 10 min,
puis à 3 min.

**Au clavier**
- **Palier** : le vecteur vitesse sur l'horizon, ailes à plat, **200 m/s**. Ajuster la manette (Maj / Alt, ou ↑ ↓)
  pour tenir la vitesse.
- **Virage en palier** (AP coupé) : **Q/E** (A/E) par petites pressions, et **lâcher vers 20°** : la vitesse de
  roulis acquise emmène encore une dizaine de degrés (mesuré en jeu : touche tenue jusqu'à 29°, inclinaison finale 41°).
  Une fois l'inclinaison voulue, **lâcher** : la loi normale tient l'inclinaison **et la pente** — elle ajoute d'elle-même la portance du virage
  (1,15 g à 30°) ; ne pas toucher S. Pour sortir, roulis inverse jusqu'aux ailes à plat **environ 5° de cap avant** le
  cap voulu (taux de virage = g·tan(inclinaison)/vitesse : à 200 m/s et 30°, ≈ 1,6°/s ; un demi-tour prend ~2 min).
- **Montée** : de la puissance et le nez en haut pour **500 m** ; commencer la mise en palier **à un dixième du taux
  de montée** avant l'altitude (à 20 m/s de montée, 200 m avant).
- **Descente** : la puissance réduite, le nez un peu bas ; même anticipation.
- **Ralentir** à 160 m/s : la puissance réduite, le nez qui monte un peu à mesure.
- **L'autopilote** : **'** (ù en AZERTY) tient l'altitude et le cap actuels ; **⇧'** l'auto-manette (la vitesse
  actuelle ; Maj / Alt la changent de 10 m/s par seconde). Le manche passe outre ; lâché, la nouvelle altitude ou le
  nouveau cap est tenu.
- **À la souris** (depuis le 9 déc. 2026, [PLAN-MENU-HAUT](PLAN-MENU-HAUT.md) MH4) : la barre du haut d'un avion
  porte ses puces, à la place des horloges et du SAS du vaisseau :
  - **AP** (les tenues), **A/THR** (la vitesse) et **NAV** (le plan de vol) : un clic les engage ou les relâche, comme
    leurs touches ;
  - **TRAIN** : un clic sort ou rentre le train, comme G ;
  - chaque puce s'allume quand elle est engagée.

**Par `__bh`**

```js
const c = __bh.camera;
for (let i = 0; i < 10; i++) __bh.step(1 / 30);               // en l'air, en mode avion : les maintiens acceptent
c.apSet({ ap: true, athr: true, alt: 3000, hdg: 90 * Math.PI / 180, spd: 200 });  // alt m mer, hdg rad, spd m/s
for (let i = 0; i < 30 * 60; i++) __bh.step(1 / 30);          // une minute
({ alt: c.geoNow().alt, cap: c.attitudeNow().heading * 57.3, v: c.airFlight.last.speed, modes: c.jetModes });
```

`apSet` peut se rappeler sans risque (`hdg` : n'importe quel angle en radians, ramené à 0–2π ; `{ ap: false }` coupe les
maintiens et laisse l'auto-manette ; `{ athr: false }` l'inverse) ; **`jetToggle("ap")` bascule** (un second appel coupe tout) et refuse tant que
l'avion n'est pas en l'air en mode avion. Écrire `c.pilot.throttle` pendant que l'auto-manette tient la désengage.

**Réussi quand** : altitude à ±30 m, cap à ±2°, vitesse à ±5 m/s pendant 10 s (les seuils de l'instructeur sont du
même ordre).

**Erreurs**
- Courir après l'altitude : de grosses corrections qui dépassent. Petites corrections, tenues.
- Tirer en virage « pour ne pas descendre » : la loi normale le fait déjà ; S ajouterait une ressource (jusqu'à 7 g).
- Mettre en palier trop tard : à un dixième du taux de montée avant l'altitude.

## Leçon 5 — L'énergie, l'incidence et les limites

**But** : savoir jusqu'où on peut tirer, et ce qui arrive au-delà.

**À comprendre**
- Le HUD montre **α** et, sur l'arc entre le vecteur vitesse et le nez, une parenthèse verte (meilleure finesse),
  un trait ambre (85 % du décrochage), une barre rouge (le décrochage). Le **chevron d'énergie** à côté du vecteur
  vitesse dit si l'on gagne ou perd de la vitesse.
- **Facteur de charge** : 7 g par défaut (réglage 5–9) ; **au-delà de 10,5 g tenus 0,25 s, la structure casse**
  (avec les dégâts actifs). Le **corps du pilote** : voile gris puis noir au-delà de sa tolérance, **perte de
  connaissance** si le voile noir dure 1,5 s (~8 s inconscient) ; voile rouge sous −1,5 g.
- **Les protections** : l'**Auto-GCAS** tire à 5 g et remet les ailes à plat quand le sol arriverait (armé train
  rentré, hors loi directe et hors décollage automatique U ; pas de ressource quand l'avion s'éloigne déjà du sol — en
  montée, ou dans la minute qui suit l'envol sans descendre —, une crête devant lui la déclenche toujours) ; l'**Auto-ACAS**
  évite un autre appareil.
- **Loi directe** (Réglages › Jeu › F-35 › Loi de pilotage) : plus de protection, la vrille devient possible ; on en
  sort en lâchant tout une dizaine de secondes.

**À essayer** : en palier à 3 000 m, tirer progressivement en virage et regarder G et α monter ; relâcher avant
l'ambre. En Réaliste, réduire la manette en tenant l'altitude jusqu'aux premières vibrations, puis **⇧X**.

**Par `__bh`** : `c.airInfo()` → `nz` (g), `alpha` (rad), `buffet`, `stalled`, `gPeak` ; `c.airFlight.margins()`
(0…1 : g, chaleur) ; `c.airFlight.failure` (la raison d'une perte).

## Leçon 6 — Le tour de piste et l'atterrissage

**But** : revenir sur la piste et s'y poser doucement. Ce sont les étapes des leçons « Tour de piste » et
« Atterrissage » de l'école.

**À comprendre** : on se pose sur une **pente de 3°** vers un point de visée, à une vitesse d'approche stable ; on
**arrondit** (on adoucit la descente) près du sol pour toucher à moins de 3 m/s de vitesse verticale.

| Étape | Chiffres de l'école |
|---|---|
| **Vent arrière** | **300 m** au-dessus du terrain, **1,8 km** à côté de la piste — le tour de l'école est **à droite** (la piste à votre droite en vent arrière) —, **100 m/s**, **train sorti** (G) |
| **Dernier virage** (base) | **3 km** après le seuil : un **demi-tour continu de 900 m de rayon** vers l'axe, en descendant vers **200 m** — à 100 m/s cela demande ≈ **49°** d'inclinaison (≈ 36° à 80 m/s : ralentir avant) ; l'autopilote, limité à 30°, ne le vole pas |
| **Finale** | dans l'axe, sur la pente de 3° vers le **point de visée, 300 m après le seuil**, à la vitesse d'approche ; volets (P) ; le seuil réel : `c.ilsRunways("KEDW").auto.rwy` (`lat`, `lon`, `hdg`, `elev`, `len`) |
| **Arrondi** | à partir de **14 m** : la descente adoucie sous 1 m/s, **manette au ralenti** |
| **Toucher** | dans la zone **150–900 m** après le seuil ; manette 0 = freinage automatique ; rester dans l'axe au lacet |

Vitesse d'approche (calcul, formule de l'ILS) : ≈ **92 m/s** réservoirs pleins, ≈ **81 m/s** à 16 t. À la même
hauteur, on se pose plus lentement léger.

**Verdict au toucher** (taux de chute, réglage `crashSpeed` = 4,5 m/s) : **≤ 3 m/s posé**, ≤ 4,5 m/s dur (train
endommagé), au-delà **écrasé**.

**Au clavier** : G (train) au vent arrière ; P (volets) en finale ; la pente se tient au **vecteur vitesse posé sur
le point de visée**, la vitesse à la manette ; arrondi en tirant doucement S à 14 m ; X (manette coupée) au toucher.
Une approche ratée se rattrape : plein gaz (**Z**, W en AZERTY), montée, train rentré, nouveau tour.

**Par `__bh`** : le plus simple est l'ILS (leçon 7). À la main, placer l'avion en finale :

```js
// 5 km avant le seuil d'Edwards dans l'axe, à la hauteur de la pente — comme le test ils.e2e
// (lat, lon : un point de l'axe à 5 km du seuil — src/game/ils.ts fromRunway le calcule ; 260 m ≈ 5 km × tan 3°)
__bh.game.flyAt(lat, lon, 260, capPiste, 90);
const c = __bh.camera; c.gearDown = true; c.gearExt = 1; c.gearInit = true; c.airFlight.cfg.flaps = 1;
```

puis lire le journal : `__bh.game.log.events.filter(e => e.kind === "pilot")` contient « Touchdown … · X m/s down ».

**Erreurs**
- Arrondir trop haut : l'avion flotte puis tombe. L'arrondi à 14 m, la descente adoucie, pas arrêtée.
- Plonger vers la piste : suivre la pente, le point de visée immobile dans le pare-brise.
- Laisser de la puissance à l'arrondi : l'avion flotte au-delà de la zone. Manette au ralenti.
- Lent et bas en finale : de la puissance d'abord.

## Leçon 7 — L'approche ILS

**But** : se poser par tout temps en suivant deux faisceaux : l'**alignement de piste** (localizer) et la **pente**
(glideslope : la pente publiée de l'approche — 3° le plus souvent, 4° à Marseille 31R ; 3° pour une approche construite. Depuis le
15 nov. 2026 les aiguilles, le guidage et le contrôle du relief la suivent ; avant, toutes étaient volées à 3°).

| Point | Chiffres |
|---|---|
| Jonction (depuis le 15 nov. 2026) | **dans l'axe** si l'avion arrive par l'arrière de la finale ; sinon un **guidage** : vent arrière à **6 km** de l'axe, de son côté, jusqu'à 24 km du seuil, puis une étape de base vers la finale à **16 km** — jamais au-dessus du terrain, jamais de demi-tour à un point fixe. Chaque branche à **300 m** au moins au-dessus du relief ; la jonction sous la pente (≈ 800 m sol) ; un palier au-dessus d'une crête sous l'alignement, la pente rejointe après |
| Point d'approche initiale (IAF) | **18,5 km** dans l'axe : l'attente s'y fait quand elle est demandée (`{ hold }`) |
| Alignement | intercepté à 30–45°, ailes à plat quand l'aiguille se centre |
| Pente | rejointe **en palier, par en dessous** : la descente commence quand le losange se centre (~4 m/s à 85 m/s) — jamais en plongeant depuis au-dessus |
| Point d'approche finale (FAF) | **9,3 km** : train, volets, vitesse, stable — aiguilles à moins d'un point |
| Minimums | **60 m** : stable, on continue ; sinon remise de gaz droit devant |
| Arrondi | à **14 m**, descente < 1 m/s, ralenti, toucher **150–900 m** après le seuil |

**Conditions** : un avion (F-35, A320), en l'air ; une piste nommée est acceptée à toute distance. Sans nom, le terrain
est celui choisi (`approachSelect`), sinon la destination du plan de vol, sinon le plus proche **devant** l'avion (à ±60° de la
route) à moins de 150 km. L'extrémité et l'approche sont choisies comme un contrôleur le ferait (PLAN-APPROCHES, depuis le
15 nov. 2026) : un vent arrière de plus de 10 kt l'exclut, dès 5 kt l'extrémité face au vent passe d'abord ; puis l'aide réelle
(l'ILS réel — aux États-Unis celui publié par la FAA, son CIFP, ailleurs celui de nav.dat —, la plus haute catégorie, puis un
localizer, puis l'approche construite) ; une piste trop juste est écartée
(A320 : 2 000 m) ; enfin le **sens d'arrivée** — par vent calme, l'extrémité dont l'approche vient du côté de l'avion (venu du
sud à Toulon-Hyères : la 31 ; de l'est : la 23 ; du nord, la 13 construite est écartée — sa pente passe sur les collines au
nord-ouest de Hyères — : la 23). Le message dit le choix et sa raison (« LFML ILS 31R — CAT I »). L'approche coupe tous les autres automatismes (le dernier ordre gagne, leçon 0 ; l'autopilote de guerre reste engagé quand c'est lui qui se pose — avant le 8 déc. 2026, l'approche le coupait), le STOVL et l'autopilote en cours, puis vole
elle-même (`ilsRun.phase` : `toIaf`, `intercept`, `final`, `flare`, `rollout`, `missed`, `done` ; et `base`, `hold`),
sort le train et les volets, coupe la manette à l'arrondi. Elle refuse une approche **construite** dont la pente rentre dans le
relief (une approche réelle, publiée dégagée de ses obstacles, est volée comme publiée — le relief connu qui la contredit est dit ; avant
AP10, refusée aussi : 94 dans le monde, Marseille 31R pendant l'arrivée de ses tuiles) ; l'altitude d'un seuil que les données mettent
plus de 150 m sous le relief (OurAirports à 0 m à Minsk) est prise au relief ; le choix
automatique écarte une approche **construite** dont la pente rase le relief, ou dont le relief autour de la jonction (4 à 26 km,
7 km de part et d'autre, + 1 000 ft) passe au-dessus de la pente (« relief » : la 22R construite de Nice, au-dessus de Monaco et du
mont Agel — prise depuis le nord-est, l'A320 survolait la piste à 1 250 m). Trop haut pour rejoindre à 3° (l'A320 : 2,5°), il
reçoit des milles en plus : un crochet de son côté (`DOG`), ou une étape de base repoussée. Le plan de jonction se lit dans `ilsRun.join.plan` (`entry` : `straight` ou `vectors`, `pts` : `INT`, `DW`,
`BASE`, `JOIN` avec leur hauteur au-dessus de la mer, `floors` : les paliers jusqu'à la capture de la pente).

**À la carte tactique** (PLAN-APPROCHES AP4) : un clic sur un terrain ouvre sa fiche — le choix automatique et sa raison,
chaque extrémité avec le vent sur elle et ses approches (« ILS 31R · 111.15 · 4.0° · CAT I · nav.dat 2013 ») — : un clic sur une
approche la choisit, **Armer l'approche** l'enclenche, **Auto** rend le choix automatique, **Guidage / Par sa transition** pour une
approche publiée. Sur la carte, l'approche choisie (cyan) ou volée (magenta) : son cône, ses repères et leurs altitudes, la
jonction prévue, la remise de gaz ; un clic sur l'axe d'une autre approche ou sur un seuil la choisit ; **PROF** montre le profil
vertical (le relief, la pente, les repères, l'avion).

**Au radar** (AP5) : sur le radar du HUD, un clic sur un terrain choisit son approche (automatique) et la dessine ; un clic sur
l'axe d'une autre approche, ou sur un seuil, la choisit. Sur la TSD du F-35, le même au toucher, et l'en-tête nomme l'approche
choisie (son cap et sa distance au seuil).

**À la roue** (PLAN-APPROCHES AP8) : Tab › **Approche** — « Auto — LFML ILS 31R » (le choix automatique, sa raison au centre), **Terrain ›** (la destination du plan, celui choisi, les cinq plus proches devant), **Piste ›** (chaque extrémité : longueur, vent, en service), **Approche ›** (ILS, LOC, RNAV, construite, leur source), **Entrée ›** (guidage radar, une transition publiée, une attente d'un tour ou jusqu'à autorisation), **Armer l'approche** / **Désarmer**, **Remise de gaz**, **Autorisé** (pendant une attente), **Affichages ›** (toutes les pistes au HUD, l'approche sur les cartes, le profil vertical, le directeur de vol). Les options au Labo, Jeu › Approches (le vent arrière maximal du choix automatique, 10 kt ; les approches construites dans les listes ; l'approche sur les cartes ; le profil). Le HUD montre en vert
les points de pente à droite, ceux de l'alignement en bas, des losanges magenta, et la phase (`IAF`, `LOC`, `LOC GS`,
`FLARE`, `ROLL`, `GA`). Toucher le manche ou la manette repasse en manuel.

**À l'écoute** (PLAN-APPROCHES AP9) : à l'engagement, le contrôle donne l'autorisation avec les vraies valeurs (« Sofia approche :
autorisé approche ILS piste 09, descendez 2000 m, QNH 1013 » — montez, maintenez ou descendez selon l'altitude de la jonction ; aucune
altitude si l'appareil est déjà établi ; le QNH du METAR en météo réelle, 1013 sinon). Dès que le localizer est reçu, son **indicatif en
morse** (1 020 Hz : « ISL » à Sofia) — l'aide identifiée avant d'être volée ; puis les **radiobalises** de nav.dat survolées : extérieure
(400 Hz, traits), médiane (1 300 Hz, point-trait), intérieure (3 000 Hz, points). Réglages Jeu › Approches (`ilsIdentAudio`,
`markerAudio`).

**Le directeur de vol** (PLAN-APPROCHES AP7b, depuis le 15 nov. 2026) : en manuel, le guidage de l'approche reste au HUD — un
**cercle magenta à ailettes** (le repère de guidage) et un pointillé depuis le vecteur vitesse. Il est placé à la **pente
demandée** et décalé du côté où il faut **incliner** (d'un tiers de l'inclinaison qui manque, 8° au plus) : amener le vecteur
vitesse dessus et l'y garder vole la jonction, l'interception et la finale comme l'autopilote les volerait. Réglage
`hudDirector` (activé par défaut). Vérifié par l'e2e `fd-approach` : 14 km avant la 27R de Roissy, 900 m à côté de l'axe et
sous la pente, l'autopilote coupé, le F-35 volé au manche sur le seul repère, établi (aiguilles à moins d'un demi-point
pendant 10 s) à 11,2 km.

**Par `__bh`**

```js
const c = __bh.camera;
c.ilsRunways("KEDW");                         // les pistes possibles ; .auto = l'extrémité que le choix prendrait
c.approachSelect({ field: "LFTH", approach: "C23" }); // choisir (sinon tout « auto ») ; c.approachState() la relit
c.ilsStart("KEDW");                           // l'extrémité choisie ; { runway: "<numéro>" } pour en imposer une
                                              // rend toujours un message : "ILS approach: …" ou "ILS: …" (refus)
// puis avancer jusqu'à c.ilsRun === null ; c.ilsLast = { rwy, score, notes, touch: { along, across, vs } }
```

**Réussi quand** : `ilsLast.touch.along` entre 150 et 900 m, `|across|` < 8 m, et `touch.vs > -3` (`vs` est
**signé, négatif en descente** : un critère « vs < 3 » serait toujours vrai).

## Leçon 8 — Le F-35B en stationnaire, le F-35C sur porte-avions

**À comprendre** : le **F-35B** a une soufflante de sustentation et une tuyère orientable : il tient en l'air sans
vitesse tant qu'il pèse **moins d'environ 17,8 t** (184 kN de poussée verticale) — il faut donc avoir brûlé environ
3 t de carburant avant un poser vertical. Le **F-35C** se pose sur un porte-avions avec sa crosse dans un brin, et
décolle à la catapulte.

**F-35B au clavier** : **⇧B** convertit (6 s : trappes, embrayage) ; sous **65 m/s** la loi de stationnaire prend la
main : **le manche commande une vitesse sol**, **Maj / Alt une vitesse verticale** (±4 m/s), **lâché, l'avion tient
son point**. Au-dessus de 80 m/s, retour au vol normal. Sur un porte-avions : **F7** à moins de 30 km lance
l'appontage vertical (le long du bord, au-dessus du pont, descente), **U** le décollage court ou vertical.

**F-35C** : **U** sur la catapulte (72 m/s en bout de course), **F7** pour l'appontage aux brins (pente 3,5° sur le
porte-avions *Ford*, le « ball » de l'officier d'appontage, le brin arrête l'avion en 100 m à 4,5 g au plus).
Au toucher, plein gaz **sec** (sans postcombustion) : si le brin lâche, vous repartez (*bolter*). Brin pris, en l'air
comme sur les roues, l'autopilote tient le nez vers le pont jusqu'à l'arrêt (depuis le 3 déc. 2026 : tenir une pente
nulle pendant que le brin freine à 3–4 g faisait cabrer et redécoller l'avion). **Avec des ailiers** : en finale vers
un porte-avions, ils ne vous suivent pas sur le pont. Ils rompent et attendent au-dessus du navire (hippodrome à 450 m
et plus, sur le cap de la finale), puis rejoignent la formation quand vous repartez.

**Le porte-avions comme terrain d'approche aux instruments** (1ᵉʳ déc. 2026, PLAN-GUERRE-AAA W7) : un porte-avions en mer à moins
de 150 km apparaît en tête des terrains de l'approche (roue d'approche › Terrain, son code : **R91** le *Charles de Gaulle*, **CVN78**
le *Ford*), marqué « porte-avions en mer ». Le choisir puis armer l'approche (F7, ou la roue) engage sa récupération aux instruments :
le **F-35C** en **Case III** (marshal, pénétration, finale sur le ball, les brins), le **F-35B** en appontage vertical ; refusée en A320.
Au-delà de 35 km, l'autopilote y vole d'abord, cap sur le navire à 1 830 m (angels 6) et 200 m/s, et passe la main à la récupération
à 35 km. Le *Charles de Gaulle* : 261,5 m, piste oblique à 8,3°, trois brins, deux catapultes (avant et sur la piste oblique).

**Attention** : `carrierSpawn` pose le navire au niveau de la mer **4 km devant, où que l'on soit** (à Edwards, le
pont serait sous le désert) : se placer d'abord en mer, ou `carrierSpawn("ford", { lat, lon })`. `deckLand` attend la
carte du pont (« still loading ») : réessayer. L'état STOVL : `c.stovl.on`, `.conv` (0…1), `.hover`.

**Par `__bh`** : `c.carrierSpawn("ford")` ; `c.carrierFinal("ford", 3500, 90)` ; `__bh.fleet.fuel.f35 = 1800`
(assez léger pour le stationnaire) ; F-35B `c.deckLand("ford")` puis `c.deckLast` (`dx`, `dz`, `sink`, `grade`) ;
F-35C (`__bh.settings.f35Variant = "C"`, une image plus tard) `c.catLaunch(0)`, `c.trapLand("ford")`, `c.trapLast`.
Porte-avions par l'approche : `c.approachFields()` (`why: "carrier"`), `c.approachSelect({ field: "R91" })`, `c.ilsStart()` puis
`c.cvTransit` (en route) et `c.trapRun.case === "III"` (récupération engagée).
`c.stovlToggle()` hors porte-avions (sous 128 m/s).

## Leçon 9 — Naviguer : le plan de vol et la NAV

**Au clavier** : **⇧O** ouvre la carte en grand, le plan à gauche, **Tracer** allumé (un clic pose un point, sur un aérodrome l'aérodrome ;
altitude et vitesse par point ; carburant à l'arrivée et bingo). **⇧M** : la **NAV** — LNAV suit les branches, VNAV
la montée et une descente à 3° ; la fin du plan passe la main à l'ILS (les procédures du plan : la transition et la finale de l'approche
choisie — « IA23L, IF23L, FF23L » à Edwards ; l'approche s'enclenche à l'IF ; depuis AP-R, plus d'IAF/FAF fixes là où l'approche a ses
branches). Le HUD montre `LNAV · VNAV` et le prochain
point (magenta). Le manche coupe la NAV.

**Autres modes** (Tab › Navigation › Modes du pilote automatique) : orbite autour d'un point, hippodrome d'attente
(le **manche en roulis** coupe l'orbite comme l'attente — l'orbite le refusait avant le 9 déc. 2026 : elle tenait contre lui),
**suivi de terrain** à 100, 150 ou 300 m (il suit le relief, **pas les bâtiments** — le GCAS non plus ; il engage
seul l'AP et l'auto-manette), ravitaillement en vol, « voler vers… » un point de la carte (sur l'A320 aussi : AP1 et NAV
engagés vers le point, même sans plan de vol préalable — corrigé le 8 déc. 2026). **⌫** coupe aussi ce qui n'est qu'armé
(NAV, LOC, approche de l'A320).

**Ravitaillement en vol** (F-35B et C, perche dans le panier ; Tab › Navigation › Modes du pilote automatique ›
Ravitaillement en vol : **Ravitailleur à 25 km** ou **tout près**, puis **Automatique / Assisté / Manuel**). TEXACO 11
est rejoint par l'interception derrière son tuyau droit ; la perche sort (2,5 s). **Pré-contact** : la pointe de la
perche à 5 m derrière le panier, sur l'axe du tuyau ; tenue stable plus de 2 s (entre 1,5 et 9 m derrière, à moins de
1,6 m de l'axe, moins de 0,6 m/s de rapprochement), le ravitailleur dit
« cleared contact » (HUD `AAR CLEARED`, feu orange). Le panier se verrouille si la pointe y entre à moins de 0,42 m de
son axe, entre 0,25 et 2,6 m/s de rapprochement ; plus vite il rebondit, décentré il est manqué. Verrouillé, la pointe
pousse le tuyau : le carburant passe (feu vert, `FUEL FLOW`) tant qu'il est enfoncé de 0,9 à 4,6 m ; au-delà de 6,5 m,
**breakaway** (feu rouge : reculer à 15 m, attendre d'être à nouveau autorisé).
- **Automatique** (par défaut au niveau Débutant) : les systèmes font tout. Une tentative part après 1,5 s stable au
  pré-contact, autorisé et hors virage du ravitailleur ; ils visent **2,5 m au-delà du panier** à 1,1 m/s au plus
  (la visée jamais plus de 3 m devant la pointe), et **abandonnent** — retour au pré-contact, nouvel essai 3 s plus
  tard — si la pointe s'écarte de plus de 1,2 m de l'axe ou dépasse le plan du panier de 0,6 m sans verrouiller.
  Verrouillés, ils tiennent le tuyau enfoncé de 2,7 m ; plein, ils ressortent. Les gaz font passer en assisté, le
  manche franchement braqué (plus de la moitié) en manuel.
- **Assisté** (par défaut aux autres niveaux) : les systèmes tiennent la pointe sur l'axe et l'amènent au pré-contact ;
  **arrivé** là (ou dès que vous touchez aux gaz), la distance est à vous : **gaz + / ↑** avance la visée (1,4 m/s
  plein débattement), **gaz − / ↓** la recule, lâchés elle est tenue. Libre, la visée ne va jamais à plus de 2,5 m
  au-delà du panier, ni à plus de 1,5 m devant la pointe (1,5 m derrière elle ; 2,5 m devant avant le 9 déc. 2026) : on ne
  fonce pas à travers le panier vers l'aile.
  Le manche décale la ligne (±2 m), lâché elle revient. Le HUD l'écrit sous le carburant, avec **les touches que vous
  avez réglées** (⇧ et Alt par défaut) : `⇧ / ↑ TO CLOSE` (autorisé), `⇧ / ↑ PUSH IN` (verrouillé), `Alt / ↓ TO BACK
  OUT` (plein, départ), `Alt / ↓ BACK OFF` (breakaway) — en français `POUR ENTRER`, `POUSSER`, `POUR RECULER`,
  `RECULER`.
- **Manuel** : vous pilotez tout ; le HUD montre le panier (anneau à la couleur du feu), la pointe, l'écart (▲▼ ◀▶ en
  mètres) et la vitesse de rapprochement (rouge au-delà du rebond).

**Réussi quand** : `c.aar.s.phase === "contact"` puis `c.aar.s.flowing`, le carburant donné (`c.aar.s.given`) jusqu'à
`want` ; « cleared to depart » à la fin. **Erreurs** : arriver trop vite (rebond, « too fast ») ; pousser au-delà de
6,5 m (breakaway) ; en assisté, pousser les gaz avant le pré-contact sans regarder l'écart. **Recette non revolée** :
la loi et les repères du HUD ont changé le 21 novembre 2026 (d97a6ee4) ; ce texte suit le code, l'e2e `aar` ne l'a
pas encore revolé (voir [apprendre-a-voler-examens.md](progress/apprendre-a-voler-examens.md)). **Prouvé sur le vrai code**
(8 déc. 2026) : `tests/verify/aar-explore.test.ts` pilote le vrai `aarStep` à travers ces manœuvres, enchaînées de toutes les
façons sur 6 pas (2 267 états). Les règles de ce paragraphe y tiennent : capture, rebond, bord, plage du flux, fouet, recul de
15 m et 6 s avant la nouvelle autorisation, départ plein. Ce sont les règles du tuyau, pas le pilotage du jet. Le panier se
verrouille aussi sans le « cleared contact », comme un vrai : l'autorisation est l'appel du ravitailleur. **Le pilotage du
jet** (modes automatique, assisté, manuel) est exploré en boucle fermée depuis le 8 déc. au soir
(`tests/verify/aar-law-explore.test.ts`, 42 vols), et depuis le 31 déc. jugé à chaque pas
(`tests/verify/aar-steps-explore.test.ts` : les mains du pilote, ⌫, les attentes, le plein, les affichages ; depuis le 1er janv. 2027, les bornes de la pente, du roulis et de la manette
demandées dans les derniers mètres). En automatique, la manette fait passer en assisté et le manche à fond en
manuel. En manuel, les tenues d'altitude, de cap et de vitesse posées par la loi restent engagées : manche lâché, le jet
garde sa vitesse et peut dériver vers le ravitailleur. **Corrigé le 9 déc. 2026** : par vent, la nouvelle approche après
une rupture ou une déconnexion faisait passer la sonde 4 à 6 m au-delà du panier. La visée en automatique ralentit
maintenant avant de s'arrêter au pré-contact, et la visée en assisté reste à 1,5 m au plus devant la pointe. **Il reste un
cas** : par vent, côté gauche, après avoir reculé à la manette en contact (4,3 m). Reculez à la manette jusqu'à la position
d'attente avant de repartir.

**Par `__bh`** : `c.nav` (le plan), `c.tfStart(150)`, `c.orbitStart({…})`, `c.tankerStart({ near: true })`,
`c.modesOff()` ; TARS fait la même chose par ses outils `jet_mode` et `approach`.

## Leçon 10 — L'A320 : de la porte à l'atterrissage automatique

**But** : faire un vol complet d'avion de ligne — au sol, décollage, montée, croisière sous autopilote, approche ILS,
atterrissage automatique, roulage —, en sachant ce que fait l'automatisme à chaque instant.

**À comprendre**
- **Les lois Airbus** (commandes de vol électriques) : en loi normale le manche commande **+2,5 / −1 g** (+2 / 0 g
  volets sortis) et un taux de roulis (15°/s) ; **manche lâché, la trajectoire est tenue** (pente, et l'inclinaison
  jusqu'à 33°) ; l'inclinaison est limitée à 67° (45° en protection), l'assiette à +30° / −15° ; les **protections**
  empêchent le décrochage (α prot, α max, et **α floor** qui met la poussée TOGA d'office) et la survitesse. Des pannes
  font passer en loi alternée ou directe (moins de protections).
- **Tout est lent et anticipé** : 15°/s de roulis, des volets qui mettent ~30 s à sortir en entier, des moteurs qui
  montent en régime en quelques secondes. Les vitesses sont en **nœuds** (kt), les altitudes en **pieds** (ft).
- **Le levier de poussée a des crans** : ralenti 0, **CL** 0,6 (montée : l'A/THR y travaille), **FLX/MCT** 0,78–0,83,
  **TOGA** ≥ 0,95. On décolle en FLX ou TOGA, on ramène en CL à l'altitude de réduction, l'A/THR gère alors la vitesse.
- **Le FMA** (la bande du haut du PFD) dit ce que fait l'automatisme : poussée (`MAN FLX`, `THR CLB`, `SPEED`,
  `THR IDLE`), vertical (`SRS`, `CLB`, `ALT*`, `ALT`, `V/S`, `G/S*`, `G/S`, `LAND`, `FLARE`), latéral (`RWY`, `NAV`,
  `HDG`, `LOC*`, `LOC`, `ROLL OUT`), et `AP1`, `A/THR`. **Lire le FMA après chaque action.**
- **Les vitesses du FMGC** : au décollage **V1 ≈ VR − 3**, **VR ≈ VS1G(1+F) × 1,13 − 4** (≈ 135 kt à la masse par
  défaut, 64,8 t),
  **V2 ≈ VR + 4** ; en montée V2 + 10, puis **250 kt sous le FL100**, puis ECON (indice de coût 30) ; à l'approche
  « green dot » (≈ 2 × masse en t + 85 kt, lisse), **S**, **F**, puis **VAPP = VLS + ⅓ du vent de face** (5 à 15 kt de
  plus) en configuration d'atterrissage ; **VLS** = 1,23 × la vitesse de décrochage de la configuration.

**Le vol, étape par étape** (départ `ready` : moteurs prêts ; `cold` : poste éteint, `apu` : APU en marche)

| # | Étape | Au clavier / au poste | Ce qu'on vérifie |
|---|---|---|---|
| 1 | Au poste | Préparer un vol › départ « à la porte » ; tablette › Au sol : services (escaliers, GPU, plein), puis **Fin** : repoussage (tracteur, droit ou queue à gauche/droite) | le tracteur dételé ; frein de parc (la poignée du poste : pas de touche) |
| 2 | Roulage | lâcher le frein de parc, un peu de poussée ; la roue avant suit le **lacet** (A/D — Q/D) ; la clairance de la tour donne l'itinéraire (ligne au sol, carte du ND) | ≤ 30 kt en ligne droite, ≤ 10 kt en virage |
| 3 | Alignement | volets **P** une fois : **CONF 1+F** (becs 18°, volets 10°) | ECAM : mémo T.O sans rouge |
| 4 | Décollage | **Z** (W) = TOGA, ou le levier au cran FLX ; l'axe au lacet | FMA `MAN TOGA`/`MAN FLX` · `SRS` · `RWY` ; A/THR armé |
| 5 | Rotation | à **VR**, **S** doucement, ~3°/s, jusqu'à **15°** d'assiette | vario positif |
| 6 | Montée initiale | **G** (train rentré) ; au-dessus de 1 500 ft, levier en **CL** : l'A/THR, **déjà armé** au décollage, devient actif ; volets rentrés par étapes **au levier du poste** en accélérant au-delà de F puis S (P ne fait que **monter** d'un cran et passe de FULL à 0) | FMA `THR CLB` · `CLB` · `NAV` |
| 7 | Autopilote | **'** (ù) = **AP1** — accepté au sol ou **≥ 5 s après le décollage et ≥ 100 ft**. **Ne pas presser ⇧'** : l'A/THR est déjà armé (⇧' le couperait) | FMA `AP1`, `A/THR` |
| 8 | Croisière | le **FCU** au poste : la **molette** tourne un bouton (SPD, HDG, ALT, V/S), un **clic le pousse** (géré), **Maj tenu + clic le tire** (sélecté ; aussi le clic du milieu ou Alt + clic) — Maj tenu sur un bouton ne pousse pas les manettes ; ou Tab › **FCU** (les mêmes boutons) ; **⇧M** : NAV sur le plan de vol | FMA `ALT`, `SPEED` (tiré : `OP CLB`/`OP DES`, `HDG`, `V/S`) |
| 8 bis | Préparer l'arrivée | MCDU : F-PLN, la ligne de la destination (LAT REV) › **ARRIVAL>** : l'approche (aux États-Unis celles de la FAA — ILS, LOC, RNAV, VOR —, ailleurs l'ILS de nav.dat ou l'approche construite), sa **VIA** (transition publiée, ou NO VIA : guidage radar), **INSERT*** | le plan reçoit la transition et la finale (leurs altitudes) ; en NAV, l'approche s'enclenche à l'IF, sur l'axe ; RAD NAV : le localizer réel (KSFO 28R : IGWQ 111.70) |
| 9 | Descente et approche | ALT du FCU plus bas, tirer : `OP DES` ; volets par étapes à **FULL** (becs 27°, volets 35° — ~30 s), **G** train ; Tab › **Approche** › **Armer l'approche** (AP8 ; avant : Navigation › Approche ILS) : le FMGC vole la jonction comme un contrôleur la donnerait (cap et altitude du FCU : dans l'axe, ou vent arrière et base, jamais au-dessus du terrain ; APPR armé sur la dernière branche) | FMA `HDG`, puis `LOC*`→`LOC`, `G/S*`→`G/S`, vitesse VAPP |
| 9 bis | L'approche à la main | Pendant l'approche, couper l'AP1 (**'**, ou le mini-manche au-delà de la moitié : déconnexion instinctive) : l'approche **ne le réengage plus** (avant le 15 nov. 2026 elle le remettait à l'image suivante) ; elle règle toujours le FCU (cap, altitude, APPR), la configuration et l'A/THR — les **barres du FD** (vertes) suivent la jonction puis LOC et G/S : les centrer sur la maquette. Manettes au cran **CL** (l'A/THR tient la vitesse) ; tirer fort à basse vitesse déclenche l'**α floor** (TOGA LK) | FMA `HDG`/`ALT`, puis `LOC`, `G/S`, sans `AP1` ; FD `1 FD 2` |
| 10 | Atterrissage | avec l'AP : `LAND` sous 400 ft, **`FLARE` à 50 ft (seulement avec l'AP)**, `ROLL OUT` ; manettes au **ralenti** au toucher | toucher < 3 m/s (≈ 600 ft/min) |
| 11 | Freinage | **⇧Z** inverseurs (au sol, ralenti), **⇧B** autofrein (LO 1,7 · MED 3,0 · MAX m/s², MAX au sol seulement) ; spoilers sol : les **armer** en approche (mémo ECAM `SPLRS ARM`), sinon ils n'attendent que les inverseurs | sorti de piste < 30 kt |
| 12 | Au poste | la tour donne un poste libre ; frein de parc | — |

Remise de gaz : levier **TOGA** (Z — W en AZERTY) en approche → `GA TRK`, `SRS`, montée ; train et volets rentrés par étapes.
C'est **l'appui sur TOGA** qui remet les gaz, une seule fois. Les manettes laissées sur TOGA ne la relancent pas. Avant le
9 déc. 2026, elles la relançaient à chaque image quand l'approche revenait (volets encore sortis), et l'altitude n'était
jamais tenue. En **touch-and-go**, TOGA poussé sur la piste en approche remet les gaz au décollage. Posé et ralenti sous
30 kt, le vol est terminé (`done`), quelle que soit la phase où l'on s'est posé ; le décollage suivant est un vrai
décollage (V10 lot 10).

**La base de navigation** (26 nov. 2026, `world/navdb.ts`, `assets/nav/v1` — les VOR, NDB, DME, points et voies aériennes de
FlightGear, cycle 2013.10, GPL v2) : au MCDU, un **VOR ou un point** se tape par son identifiant dans F-PLN (le plus proche de
l'avion de ce nom) ; **LAT REV › AIRWAYS>** : `VIA/GO TO` (ex. `UN872/LESDO`) insère les points de la voie aérienne après le point
révisé, son nom écrit au-dessus de ses branches (« AWY/WPT MISMATCH » sinon) ; au ND, les boutons **VOR.D**, **NDB** et **WPT** de
l'EFIS montrent les VOR et DME (croix, cerclée pour un VOR-DME), les NDB (triangles) et les points (losanges) en magenta.
**Les SID et STAR** (26 nov. 2026, `world/terminals.ts`, `assets/approaches/v1/procs/<terrain>.json` — le CIFP de la FAA, 755
aéroports des États-Unis ; ailleurs, aucune) : **LAT REV** au départ **› <DEPARTURE** liste les pistes (la plus longue d'abord), puis
les SID qui servent la piste choisie (`RW19B` : les deux 19), puis leurs transitions ; **INSERT*** met leurs points après le départ, avec
leurs contraintes d'altitude (`cstr`, au-dessus/au-dessous). **LAT REV** à la destination **› ARRIVAL>** : **STARS>** liste les STAR
(celles de la piste de l'approche choisie), puis **TRANS>** leurs transitions ; leurs points se placent avant ceux de l'approche. Le nom
de la procédure s'écrit au-dessus de ses branches dans F-PLN. Limites : les branches sans point (cap jusqu'à une altitude, « VA »,
guidages) ne donnent pas de point — le plan reprend au point suivant — ; les limites de vitesse publiées ne sont pas reprises ; **les contraintes
sont tenues** (26 nov. 2026) : en montée gérée (**CLB**, bouton d'altitude poussé), un « au-dessous de » du plan devant l'avion
le fait palier à cette altitude (**ALT CST\***, **ALT CST**, chiffre **magenta** au PFD) jusqu'au point, puis il remonte vers
l'altitude du FCU ; en descente gérée (**DES**), un « au-dessus de » fait plancher. En OP CLB/OP DES (tiré), les contraintes
sont ignorées, comme sur l'avion. **La descente gérée** (26 nov. 2026) : le FMS bâtit le chemin
de descente à rebours depuis la destination (3°, avec un palier au FL100 pour ralentir à 250 kt et un autre avant le premier point de
l'approche pour ralentir), sous et sur les contraintes des STAR et des approches. En croisière, **affiche l'altitude basse au FCU et
pousse le bouton** avant le T/D : **DES** s'arme (bleu au FMA) et la descente commence au T/D ; poussé après, elle commence à
l'instant. En DES, l'avion suit le chemin (le rond magenta **VDEV** à droite de la bande d'altitude montre où est le chemin) ; trop
vite, il quitte un peu le chemin pour la vitesse et le PFD écrit **MORE DRAG** (sors les aérofreins). Au **DECEL**, la phase approche
commence d'elle-même (vitesse vers green dot). Au ND : **T/C** et **T/D** (flèches blanches, T/D cyan quand DES est armé), **DECEL**
(« D » cerclé, magenta en NAV), les contraintes cerclées magenta (ambre si la prédiction les manque) ; dans F-PLN, les lignes
**(T/C)**, **(T/D)**, **(DECEL)** et l'altitude prévue à chaque point. Attention : en palier (ALT), changer l'altitude du FCU ne fait
plus bouger l'avion ; il faut pousser ou tirer le bouton.

**Le glide dans le poste** (26 nov. 2026, réglage `a320GlideAid`, oui par défaut — Réglages › Affichage › L'A320) : l'aide « Piste
et approche » du F-35 dessinée sur la vue du poste de l'A320 — le contour de la piste à portée, son axe prolongé sur 15 km, le point
visé du glide et l'avion dessus, la distance et l'écart à l'axe, le vent, FLARE. Le vrai A320 n'a pas de collimateur tête haute :
c'est une aide du jeu.

**Le FCU depuis une tablette d'équipage** (depuis le 2 déc. 2026, PLAN-CREW-COCKPIT CK2) : la console Crew d'un équipier montre tout le
FCU (les quatre boutons tournés, poussés, tirés ; AP1, AP2, A/THR, LOC, APPR, EXPED, SPD/MACH, TRK-FPA, pas de l'altitude, FD) et la FMA,
sous ses vues PFD, tableau de bord, ND et approche ; ce sont les mêmes appels au FMGC que les boutons du poste ([CREW.md](CREW.md)). L'ECAM et ses procédures se traitent aussi depuis la tablette (CK3 : ENG MASTER, FIRE P/B, AGENT ; les manettes restent au pilote).

**La roue de l'A320** (Tab maintenu, depuis le 26 nov. 2026 — avant, la roue des vaisseaux) : **Pilote auto ›** (AP1, A/THR, FD,
LOC, APPR, EXPED, NAV), **FCU ›** (Vitesse, Cap, Altitude, V/S : des pas ±, **Sélectée/OP CLB…** = le bouton tiré, **Gérée/NAV/Palier**
= poussé — les mêmes appels que les boutons du poste), **Configuration ›** (train, volets par cran 0–FULL, aérofreins, spoilers
sol armés, autofrein LO/MED/MAX, inverseurs, frein de parc — au poste, sa poignée : un clic la serre, un autre la lâche, la molette aussi —), **Approche ›**, **Instruments ›** (mode et échelle du ND, baro STD/QNH),
**Décollage facile** (aligné : CONF 1+F, TOGA, rotation à VR jusqu'à 12°, train rentré au vario positif, AP1 à 400 ft, manettes en
CL à 1 500 ft, volets rentrés — par les commandes de l'avion), **Assistance ›** (Réaliste : rien n'est fait à la place de
l'équipage ; **Assisté** : train, volets, CL, AP1, spoilers sol et ralenti à 20 ft à leur moment — `settings.a320Assist`), **Vue**.
Par `__bh` : `__bh.camera.a320EasyTakeoff()`, `__bh.settings.a320Assist = "assisted"`.

**Démarrage à froid** (`a320Start: "cold"`) : la **tablette › Systèmes** donne les check-lists de FlightGear (11
procédures, 9 normales), chaque item montré par un anneau sur sa commande ; doc : APU disponible ~52 s après MASTER,
un moteur au ralenti ~47 s après ENG MASTER. La même page arme les **76 pannes** (tout de suite, à V1, au décollage, au
hasard, à une vitesse) : la lecture de l'ECAM et ses procédures (actions en cyan qui s'effacent une fois faites) est
la suite de cette leçon.

**Par `__bh`**

```js
__bh.settings.vessel = "a320"; __bh.settings.a320Start = "ready";
// (attendre __bh.fleet.active === "a320")
__bh.game.lineUp("Paris – Le Bourget");      // puis attendre de nouveau !!__bh.camera.a320Sys (le placement le refait)
const c = __bh.camera;
c.airFlight.cfg.flaps = 0.25;                 // le levier des volets / 4 : 0.25 = cran 1 (1+F au sol), 1 = FULL
c.a320Park = false; c.pilot.throttle = 1;     // TOGA (0.6 = CL, 0.78–0.83 = FLX/MCT)
// la rotation : le manche (c.pilotInput enveloppé, comme pour le F-35) tiré quand la vitesse passe VR ;
// la vitesse air : c.airFlight.last.speed [m/s] (135 kt ≈ 69 m/s)
// en l'air depuis ≥ 5 s et ≥ 100 ft : c.a320ApKey("ap") ; l'A/THR est déjà armé : if (!c.a320Fmgc.athr) c.a320ApKey("athr")
// le FMA lisible : c.a320Fmgc.fma() ; inverseurs c.a320ReverseToggle() ; autofrein c.a320AutobrakeCycle()
// le FCU par code : c.a320Fmgc.altTurn(n), .altPush(), .altPull(), .hdgTurn(n), .spdTurn(n), .vsTurn(n)…
//   (crans du bouton ; SPD 100–399 kt, ALT 100–49 000 ft) ; ses champs c.a320Fmgc.spd, .hdg, .alt sont lisibles
c.ilsStart("LFPB");                           // l'approche : l'A320 la passe à son FMGC (LOC, G/S, LAND, FLARE)
// la suivre par c.a320App (c.ilsRun reste nul pour l'A320) ; la note dans c.ilsLast
// réussi : c.ourLanded, c.airFlight.failure === null ; le journal (kind "pilot") donne le taux de chute au toucher
// pannes : c.a320Fail.arm(id, when) ; au sol : await __bh.game.atStand("LFPG", "C07"), __bh.game.pushedBack()
```

**Erreurs**
- Tirer avant VR, ou trop vite : la queue touche (un contact de ventre).
- Engager l'AP trop tôt : il refuse avant 5 s de vol et 100 ft.
- Ne pas lire le FMA : un mode armé n'est pas un mode engagé (armé : en cyan, sur la seconde ligne ; engagé : en
  vert, sur la première).
- Annoncer FULL sans laisser sortir les volets : la protection d'incidence ignore alors la trajectoire demandée.
- Croire qu'une survitesse casse l'avion : ce sont des **alarmes ECAM** (VLE 284 kt, VFE + 4 kt, VMO), pas des dégâts.
- L'arrondi automatique n'existe qu'avec l'AP : à la main, arrondir soi-même vers 30 ft.

Il n'y a pas encore de manuel du joueur pour l'A320 (prévu au plan, étape A18) ni de page A320 dans la base de
connaissances de TARS ; ce cours en tient lieu.

## Leçon 11 — S'entraîner avec l'école de vol

Tab maintenu › Leçons et défis › **École de vol** : **dix-huit leçons** — premier vol, tour de piste, atterrissage,
approche ILS, cas I et le *ball* du porte-avions, vol en patrouille, interception, canon, dix figures de voltige —,
chacune avec son schéma, ses étapes chiffrées et ses erreurs courantes.

- **Voir la démonstration** : TARS vole toute la leçon en la commentant.
- **Guidé** : TARS vole la première partie, puis vous rend les commandes.
- **Essayer** : vous volez, l'instructeur regarde, annonce les écarts et rend un **débriefing** (une lettre, une note
  sur 20, les courbes volées contre l'idéal, deux points à travailler).

**Reprendre la main** : **⌫** pendant que TARS vole (la démonstration, ou une étape de TARS en Guidé) **arrête la
leçon** et vous rend un avion sans aucun automatisme. Avant le 9 déc. 2026, ⌫ coupait les maintiens, puis la leçon les
remettait à l'image suivante, postcombustion comprise. Pendant une étape qui est la vôtre, ⌫ coupe vos maintiens et la
leçon continue. La leçon s'arrête aussi quand on s'éjecte ou qu'on change d'appareil, et on ne la commence pas une fois
éjecté.

**Une activité à la fois** : commencer une leçon, une mission, un combat, un défi, une qualification ou une figure
**arrête celle en cours**, car le dernier choix l'emporte. Deux compositions sont voulues : la figure d'une leçon de
voltige, et la qualification qu'une mission commence. Le menu Pause › *Quitter l'activité* les arrête toutes. C'est vérifié
sur le vrai contrôleur par l'explorateur des activités (`tests/verify/activities-explore.test.ts` : ACT-1, ACT-2, FLT-2),
pas encore par un e2e. Avant, chaque menu n'arrêtait que les activités auxquelles il pensait : une mission et une leçon,
ou un défi et une qualification, tournaient ensemble.

**Une activité finit avec son appareil** (28 déc. 2026) : prendre un autre appareil termine la mission, le combat, le défi, la
qualification ou la figure en cours, et le jeu le dit (« l'activité de l'appareil quitté est terminée » ; un défi affiche
« autre appareil pris »). Avant, un défi du F-35 continuait de chronométrer l'hélicoptère. Une exception : reprendre un
ailier de la flotte pendant le combat, même un A320, continue le combat et la mission. Vérifié par le même explorateur
(ACT-3) et par `crew-school.e2e.test.ts`.

**Par `__bh`** : `__bh.flight.school.open()`, `.demo(id)`, `.guided(id)`, `.tryIt(id)` (id : `"first"`, `"circuit"`,
`"landing"`, `"ils"`, `"case1"`, `"formation"`, `"intercept"`, `"guns"`, ou une figure : `"loop"`, `"immelmann"`…),
`.state()` (l'étape, son temps, `left`, `stalled`), `__bh.camera.courseLast` (la fin de la dernière leçon) ; un test suit l'état toutes les 2 s
(le chien de garde de `school-demos.e2e.test.ts`).

**Progression conseillée** : leçons 1–4 en Assisté ; l'école « Premier vol » puis « Tour de piste » en Essai ;
« Atterrissage » et « Approche ILS » ; passer en Réaliste ; le F-35B (stationnaire), le F-35C (porte-avions) ;
l'A320.

## Leçon 12 — La flotte : un A320 avec vous, changer d'avion en vol

*(Depuis le 1ᵉʳ décembre 2026 — [PLAN-GUERRE-AAA](PLAN-GUERRE-AAA.md) W1.)* En F-35 ou en A320, **en vol**, Tab maintenu ›
**Flotte** :

- **Ajouter un A320** (ou **un F-35**) : l'appareil rejoint la formation à la place suivante (Cinq, Six…), piloté par l'IA
  sur son propre modèle de vol — l'A320 garde ses limites d'avion de ligne (2,5 g, 33° d'inclinaison) et vole trois fois
  plus loin qu'un F-35, à cause de son envergure. Il porte un indicatif (AFR105…). Il reste avec vous même si vous
  réglez les ailiers IA à zéro.
- **Incarner …** : vous passez aux commandes de cet appareil, là où il est, à sa vitesse, avec sa manette et son train ;
  l'IA reprend **votre** avion à sa place exacte, dans la place de la formation que vous quittez. Tous les appareils
  continuent d'exister. Les ailiers suivent toujours le chef : c'est vous, que vous soyez en F-35 ou en A320.
- Les tenues (altitude, cap, vitesse) **ne suivent pas** : au changement, l'avion est en pilotage manuel — le F-35 et
  l'A320 gardent leur trajectoire manche au neutre ; réengagez les tenues (« ' », ⇧').
- Au sol, l'incarnation est refusée (en vol seulement, pour l'instant).
- **Donner des ordres** *(W2)* : Tab maintenu › **Flotte** › un appareil › *En formation*, *Tenir ici*, *Orbite ici*, *Me suivre*,
  *Mon plan de vol* (il vole une copie de votre plan), *Atterrir (le plus proche)*, *Retirer* ; ou **Gestion de flotte…** : la carte
  avec chaque appareil et son ordre dessiné (son plan de vol, son orbite, son point, son terrain), la liste de la flotte (son rôle :
  *ailier* dans votre formation ou *autonome* sur son ordre ; où il en est ; son altitude, sa vitesse), et pour l'appareil choisi :
  *Orbite…* et *Aller à…* d'un clic sur la carte, *Plan de vol…* point par point sur la carte puis *Envoyer le plan* (l'altitude et la
  vitesse des deux champs, dans vos unités). Un appareil autonome n'obéit plus aux ordres de patrouille (cassure, attente…) ; *En
  formation* le ramène.
- **Incarner un appareil qui suit un plan de vol** : son plan devient le vôtre — engagez NAV (A320 : AP1 et NAV ; F-35 : ⇧M) pour le
  suivre. L'appareil que vous quittez rejoint votre formation.
- **Incarner un appareil, c'est changer d'appareil** : rien de ce qui pilotait l'appareil quitté ne vous suit (ILS, orbite,
  ravitaillement, pilote automatique, maintiens, NAV), même vers un appareil du même type. Engagez ceux du nouveau. Avant le
  8 décembre 2026, d'un F-35 à un autre, l'ILS ou l'orbite continuait sur l'appareil pris ; c'est corrigé et prouvé
  (`tests/verify/fleet-explore.test.ts`). De même, un A320 quitté avec AP1 ou NAV armé les retrouve coupés quand on le
  reprend (corrigé le même jour, `tests/verify/flight-explore.test.ts`, FLT-3). Un avion laissé en vol reste là où on l'a
  laissé, suspendu ; avant le 8 décembre 2026, repris après une demi-seconde, il pouvait revenir sans position (`NaN`).
  Une vue propre à l'A320 (hublot, train, dérive) revient à la poursuite sur un autre appareil.
- Un appareil envoyé atterrir rejoint l'axe de la piste la plus proche (1 800 m au moins pour l'A320, 1 200 pour le F-35) 12 km avant
  le seuil à 900 m au-dessus, puis se pose seul et s'arrête sur l'axe.
- **Avec un A320 dans la formation, menez-la à sa vitesse** : sous sa VMO (350 kt indiqués) — 170 m/s à 3 000 m (≈ 285 kt
  indiqués) va bien. Plus vite, l'A320 incarné cabre de lui-même (protection de grande vitesse) et son pilote automatique,
  engagé à ce moment, garde la montée.
- **Le TCAS ignore votre propre flotte** : comme dans une vraie patrouille (seul le leader répond, les ailiers ont leur
  transpondeur en veille), vos ailiers et les appareils de la flotte ne déclenchent ni « Traffic, traffic » ni RA, même en
  se rapprochant pendant une jonction ou un échange ; ils restent affichés par la liaison de données. Les autres avions restent
  surveillés.
- **Une place dans votre axe se rejoint par le côté** (la quatrième du V et du losange, juste derrière vous et un peu
  dessous ; la file) : l'ailier arrivé devant elle, au-dessus ou au-dessous de vous, s'écarte d'abord sur le côté où il est
  et garde sa hauteur ; il ne rejoint le niveau et l'axe de sa place qu'en passant derrière elle (depuis le 9 déc. 2026).
  Avant, il reculait dans l'axe même, et depuis 40 m au-dessus de vous il redescendait à travers votre avion. **Il
  reste un cas** : la place 4 serrée du losange, dépassée par l'arrière, en virage, peut encore toucher votre avion de 0,2 à
  2,1 m.

**Par `__bh`** : `__bh.camera.fleetAdd("a320")`, `__bh.camera.fleetMembers()`, `__bh.camera.possess(k)` ([BH-API](BH-API.md)) ;
e2e : `war-fleet.e2e.test.ts`.

## Leçon 13 — Les interceptions : être intercepté, intercepter

*(Depuis le 1ᵉʳ décembre 2026 — [PLAN-GUERRE-AAA](PLAN-GUERRE-AAA.md) W3.)*

**En A320** — Tab › **Interception** › *Demander : escorte*, *détournement* ou *moteur détruit* : deux F-35 de votre flotte arrivent
de 20 km derrière vous. Le premier se place sur votre gauche, un peu au-dessus, et **balance des ailes** (le signal OACI « suivez-moi »).
Puis, selon votre choix :
- *escorte* : il reste à vos côtés ;
- *détournement* : il vous ordonne d'atterrir au terrain le plus proche (dit à la radio et à l'écran). **Tab › Interception › Obéir** engage
  l'approche du FMGC vers ce terrain ; virer vers lui suffit aussi. Si vous ne suivez pas : un dernier avertissement à 90 s, puis à 150 s
  **votre moteur 1 est détruit** (feu, extinction, alarmes ECAM) ;
- *moteur détruit* : il passe derrière vous et tire : moteur 1 en feu et éteint, puis le détournement.

**En F-35** — verrouillez un avion de ligne (Tab) — un vol réel du trafic, ou un appareil de votre flotte — ou interceptez-le
(INTERCEPT), puis Tab › **Interception** :
- *Prendre en flotte* : le vol quitte le trafic réel et devient un appareil de votre flotte (son indicatif, son type, sa livrée gardés),
  qui continue sa route ; *Formation avec moi* : il rejoint votre formation — et vous pouvez alors l'**incarner** (Flotte › Incarner) :
  un avion d'un autre type que l'A320 vole avec le **modèle de vol de l'A320**, mis à l'échelle de sa masse, et c'est dit ;
- *Détourner* : il est envoyé atterrir au terrain le plus proche, et s'y pose seul ;
- *Détruire un moteur* : à moins de 1,5 km, une rafale sur le moteur 1 — en feu, sa poussée qui tombe, en panne (les dégâts par zones,
  leçon 14) —, puis le détournement.

**Par `__bh`** : `camera.interceptRequest(outcome, fromM?)`, `camera.hijackComply()`, `camera.hijack`, `camera.interceptAct(act)`,
`camera.fleetTakeTraffic(callsign)`, l'ordre `{ kind: "intercept", target, outcome }` ([BH-API](BH-API.md)) ; e2e `war-intercept`,
flight-lab `war-intercept-divert`.

## Leçon 14 — Voler endommagé

*(Depuis le 1ᵉʳ décembre 2026 — [PLAN-GUERRE-AAA](PLAN-GUERRE-AAA.md) W4. Seulement avec les dégâts activés — Réglages, `damage`.)*

Un obus ou l'éclat d'un missile touche **une zone** de l'avion : le moteur (les deux de l'A320), une demi-aile, la profondeur, la dérive,
le fuselage (réservoirs, hydraulique), le train. Chaque zone change le vol :

- **Une aile touchée** perd une partie de sa portance : l'avion **roule vers elle**. En F-35, le calculateur de vol le tient à plat avec ce
  qui reste de ses ailerons — vous le sentez à un roulis plus lent vers la bonne aile, et à la limite de facteur de charge abaissée
  (*STRUCTURE · LIMITE G*). Sans calculateur (loi directe), l'avion se couche seul : contrez au manche, inclinaison vers la bonne aile,
  gardez de la vitesse (les ailerons sont plus efficaces vite), posez-vous vite et à plat. Une aile percée fuit (*FUITE CARBURANT*).
- **Un moteur en feu** (*FEU MOTEUR*, alarme rouge, fumée noire et flammes derrière l'avion) brûle et se ronge : sa poussée tombe, il tombe
  en panne en une dizaine de secondes. **Réduisez les gaz, déclenchez l'extincteur** : en F-35, la roue (Tab) affiche *Extincteur* en tête
  tant qu'il brûle (une seule bouteille ; le feu éteint neuf fois sur dix, le moteur coupé) ; en A320, la procédure de l'ECAM (THR LEVER
  IDLE, ENG MASTER OFF, ENG FIRE P/B, AGENT 1, puis AGENT 2 si le feu tient) — ou `__bh.camera.extinguish()`, qui fait le même geste.
- **Moteur perdu** : en F-35, planez vers le terrain le plus proche ; en A320, l'autre moteur vous ramène.
- **Profondeur, dérive, hydraulique** : l'avion répond plus mollement (*COMMANDES DE VOL %*) ; **le train touché** se bloque où il est.

Vos ailiers et les appareils de votre flotte prennent aussi leurs dégâts : touchés, ils fument, ralentissent, se couchent s'ils perdent une
aile ; incarner un appareil endommagé, c'est hériter de ses dégâts. Un nouveau vol (placement, scène) répare l'avion.

**Par `__bh`** : `camera.damageHit(zone, part, by?, { fire? })`, `camera.damageInfo()`, `camera.extinguish()`, `camera.damageMember(k, …)`,
`camera.damageRepair()` ([BH-API](BH-API.md)) ; e2e `war-damage`.

## Leçon 15 — S'éjecter

*(Depuis le 1ᵉʳ décembre 2026 — [PLAN-GUERRE-AAA](PLAN-GUERRE-AAA.md) W5. Le F-35 seulement : l'A320 n'a pas de siège éjectable.)*

Quand l'avion ne se pilote plus — une aile partie, plus de moteur trop bas pour planer jusqu'à une piste, le feu qui ne s'éteint pas —,
**tirez la poignée** : **⇧⌫ deux fois en 2 secondes**, ou la roue (Tab) › *Éjection* › *S'éjecter !*. Le siège (un Martin-Baker US16E)
fait tout seul : la verrière part, la fusée vous sort de l'avion (16 g un tiers de seconde), un petit parachute stabilise le siège, puis le
siège se détache et la voile principale s'ouvre — en moins de trois secondes à basse altitude ; au-dessus de 4 500 m, le siège vous
laisse d'abord descendre sous le petit parachute jusqu'à un air respirable. Sous la voile, vous descendez à environ 7 m/s ; la caméra
vous suit, l'avion abandonné s'écrase plus loin (sa colonne de fumée). Le siège marche aussi **au sol, à l'arrêt** (zéro-zéro) : la
fusée vous monte assez haut pour que la voile s'ouvre.

Une fois éjecté, l'avion abandonné ne vole plus rien pour vous : toute demande d'automatisme (approche, ravitaillement,
voltige, orbite, attente, et aussi les maintiens : pilote automatique **U**, NAV et « voler vers », suivi de terrain) est refusée
avec le message « Éjecté : l'avion abandonné ne vole plus rien pour vous » (depuis le 8 déc. 2026 ; avant, plusieurs
s'engageaient encore sur l'épave). Ses armes non plus : missiles, bombes, leurres et canon sont refusés (« Éjecté : plus
d'armes »). Il en va de même quand vous passez sur l'A320 pendant un combat (« Armes : celles du F-35 »). Avant le 8 déc. 2026,
l'A320 pris en plein combat tirait encore les missiles, les leurres et le canon du F-35, et l'épave abandonnée ses leurres et
son canon.

Posé — au sol, ou dans l'eau avec votre canot —, **la roue s'ouvre** : incarnez un appareil de votre flotte encore en vol
(*Incarner Deux*…) et reprenez le combat. Sans flotte, c'est le débriefing (« Éjecté — posé sain et sauf »).

**Par `__bh`** : `camera.eject()`, `camera.ejectInfo()` (phase, hauteur, vitesse de descente, eau), `camera.possess(k)` une fois posé
([BH-API](BH-API.md)) ; e2e `war-eject`.

## Leçon 16 — Le combat tournoyant : ce que font les agresseurs, ce que font vos ailiers

*(Depuis le 1ᵉʳ décembre 2026 — [PLAN-GUERRE-AAA](PLAN-GUERRE-AAA.md) W6. Combat « Dogfight à deux contre deux — Méditerranée ».)*

Les chasseurs adverses volent désormais avec le vrai modèle de vol du F-35 : un virage serré leur coûte de la vitesse, un piqué leur en
rend. Ils pilotent comme un pilote de chasse, par le **vecteur portance** — l'inclinaison et le facteur de charge —, et choisissent leur
manœuvre selon la géométrie : **cassure** si vous êtes dans leurs six heures et proche (tout le facteur de charge vers vous), **yo-yo haut**
s'ils arrivent trop vite à l'intérieur de votre virage (ils montent pour ne pas vous dépasser), **yo-yo bas** s'ils sont trop lents ou
dehors (ils piquent à l'intérieur pour couper), **ciseaux** quand vous êtes tous les deux lents et côte à côte (les as seulement),
**dégagement** s'ils ont perdu leur vitesse, puis **canon** dans leur enveloppe. Leur niveau (Réglages, F-35, l'habileté des agresseurs) :
le novice tire moins de g et réagit lentement ; l'as tient sa vitesse de virage et connaît toutes les manœuvres.

**Ce qu'il faut faire** : gardez votre vitesse près de la vitesse de virage optimale (≈ 185 m/s, 360 kt), ne tirez pas tout le facteur de
charge si vous perdez de la vitesse, coupez à l'intérieur de leur virage, et ne restez jamais devant leur nez. Vos ailiers (Tab ›
Patrouille › *Engager*) combattent avec la même intelligence, au canon et aux missiles.

**Par `__bh`** : `game.fight("dogfight")`, `camera.flightOrder("engage")`, `camera.combat.world.bfmOf(id)` (la manœuvre en cours, celles
volées), `camera.wing.list[i].bfm` ([BH-API](BH-API.md)) ; e2e `war-dogfight`.

## Leçon 17 — L'A320 ravitailleur : vos F-35 sur ses tuyaux

*(Depuis le 1ᵉʳ décembre 2026 — [PLAN-GUERRE-AAA](PLAN-GUERRE-AAA.md) W8.)*

Aux commandes de l'A320 (leçon 12 : ajoutez-le à la flotte, puis incarnez-le), Tab › **Ravitailleur** : *Dérouler les tuyaux* sort
les deux paniers des nacelles sous les ailes (8 s ; feux orange : prêts) ; *Hippodrome au pilote automatique* tient 6 100 m et 140 m/s
et fait demi-tour toutes les 150 s ; *Ailiers au ravitaillement* envoie les F-35 de la flotte, Deux au tuyau droit, Trois au gauche.

Chacun vient d'abord en **observation** (à l'extérieur de son tuyau, une vingtaine de mètres derrière), puis **derrière son panier**
(la perche 5 m en arrière), y reste stable — le tuyau l'autorise —, avance au pas dans le panier : **contact**, le tuyau rentre de 2 m,
**feu vert** : le carburant passe (20 kg/s, 1,2 t par minute), pris dans les réservoirs de l'A320. Plein fait, il recule, se dégage
du tuyau et reprend sa place. Les deux tuyaux servent en même temps.

**Ce qu'il faut faire** : un vol stable et en palier — l'hippodrome automatique le fait ; évitez les virages pendant un contact.

**Incarner TEXACO** : le ravitailleur que vous appelez en F-35 (*Ravitaillement en vol* › *Ravitailleur tout près* / *à 25 km*) est un
A320 de la flotte, piloté par l'IA sur son propre modèle de vol (hippodrome de 40 km, virages à 25°, palier parfaitement tenu pendant
qu'il vous ravitaille). Prenez-le comme tout membre (Tab › Flotte › *Incarner TEXACO 11*) : vous voilà son commandant de bord, ses tuyaux
déroulés, son hippodrome au pilote automatique, et le F-35 que vous quittez vient se ravitailler sur votre panier.

**Par `__bh`** : `camera.tankerTrail({ on, orbit, alt, spd })`, `camera.tankerRefuel(k?)`, `camera.tank320Info()` (les tuyaux, leurs
receveurs, leurs étapes, leurs feux, le carburant donné) ([BH-API](BH-API.md)) ; e2e `war-tanker`.

## Vérifié en jeu

Les recettes de ce cours ont été volées telles quelles par l'e2e `tests/e2e/apprendre-avions.e2e.test.ts`
(6 novembre 2026, ce Mac, fenêtre visible ; captures dans [apprendre-avions.html](apprendre-avions.html) et
`progress/apprendre/`) :

| Leçon | Résultat mesuré |
|---|---|
| 0 et 3 — le F-35B aligné à Edwards, décollage | quitté le sol en 11 s ; 8 s plus tard vario +16 m/s à 117 m/s, inclinaison 0°, train rentré — revolé le 16 nov. 2026 (avant : +35 m/s, l'Auto-GCAS tirant l'avion à l'envol) |
| 4 — palier sous `apSet`, puis virage à la main | 3 000 m, 270°, 200 m/s tenus exactement ; virage vers 000° à 2 999–3 000 m sans toucher S (touche tenue jusqu'à 29° : 41° atteints) |
| 7 — ILS d'Edwards depuis 12 km | 20/20 : toucher à 470 m du seuil, 0,6 m de l'axe, −0,8 m/s |
| 8 — le F-35B posé verticalement sur le Ford (`deckLand`) | posé à 0,5 m du point, 1,2 m/s, « OK » |
| 10 — l'A320 du Bourget | décollage TOGA en 28 s, AP1 engagé (FMA `MAN TOGA · SRS · RWY TRK`, A/THR armé) ; ILS depuis 19 km : 20/20, toucher à 786 m, 1,1 m de l'axe — revolé le 15 nov. 2026 (PLAN-APPROCHES AP1) : l'ILS **07** réel de nav.dat choisi, 20/20, toucher à 666 m, 0,7 m de l'axe |
| Après un crash | pause et écran de perte ; un placement efface la panne, l'écran reste ; « Continuer sans dégâts » relance |

Six sur six, deux passages complets identiques. Non vérifiés en jeu : le tour de piste et le vol bas sur Paris à la
main, la catapulte et les brins du F-35C, la navigation (leçon 9), le démarrage à froid de l'A320.

---

# Partie II — La référence

## 1. Les appareils

| Id | Appareil | Modèle de vol | Définition |
|---|---|---|---|
| `f35` | F-35B (défaut) ou F-35C (`settings.f35Variant`: `"B"` \| `"C"` ; **pas de F-35A**) | aérodynamique maison (boîte newtonienne, aile en deux moitiés, dérive, **tables de haute incidence**) + moteur F135 + loi de chasseur de `pilot.ts` | `vessels.ts` (`f35`), `f35/variant.ts` (le C modifie `VESSELS.f35`) |
| `a320` | A320-214 | coefficients **JSBSim** du modèle A320-family de FlightGear (GPL v2) évalués comme JSBSim, branchés par `AERO_MODELS.a320` ; FADEC ; lois Airbus (`a320/fbw.ts`) ; FMGC ; systèmes JSBSim + Nasal portés | `vessels.ts` (`a320`), `src/a320/*` |
| `ranger` | le vaisseau ailé | aérodynamique générique + fusée ; vole avec la loi avion (`isPlane`) | [VOL-VAISSEAUX.md](VOL-VAISSEAUX.md) |
| ailiers IA et flotte | `AiJet` (`game/aijet.ts`, profils `AI_PROFILES`) | point matériel sur l'ECEF WGS84 ; **F-35** : aéro et F135 du F-35, +7/−2 g, α 25°, rotation à 70 m/s ; **A320** (depuis le 1ᵉʳ déc. 2026, PLAN-GUERRE-AAA W1) : aéro JSBSim (`a320Forces`) et CFM56, +2,5/−1 g, 33° d'inclinaison tenue, 15°/s de roulis, α 14°, sans postcombustion ; un avion de ligne d'une autre famille vole ce profil mis à l'échelle de sa masse (`massScale`) ; `thrustShare` (part de poussée restante, dégâts W4) | `controller/wingmen.ts`, `controller/airfleet.ts` |
| cibles de combat | drones, chasseurs, avions de ligne, le ravitailleur TEXACO 11 | cinématiques, dans le repère plat E/N/U du combat | `game/combat.ts` |
| trafic aéroport | ADS-B lissé sur une chronologie commune ; activité complémentaire identifiée | profils visuels par famille, vent réel estimé en altitude, crabe/décrabage, contact et roulage sur le réseau ; silhouettes A320/CRJ de substitution | `controller/traffic.ts`, `traffic/profile.ts`, `traffic/airport-activity.ts` |

| | F-35B | F-35C | A320 |
|---|---|---|---|
| Masse | 20 925 kg | 24 895 kg | 64 777 kg (dont 13,5 t de charge **fixe**, 8 t de carburant) |
| Carburant | 6 125 kg | 8 960 kg | 8 000 kg par défaut ; réservoirs ≈ 19 437 kg |
| Aile | 42,7 m², allongement 2,68 | 62,1 m², 13,1 m d'envergure | 122,6 m² (JSBSim) |
| Moteur | F135 : 120 kN sec, 176 kN avec postcombustion ; τ 1,1 s ; allumage PC 0,6 s | idem | 2 × CFM56 (2 × 120,1 kN) par le FADEC |
| Loi `fbw` (p/y/r, g, α) | 0,52/0,18/3,3 rad/s, +7/−3 g, 50° | idem | 0,12/0,05/0,26 rad/s, +2,5/−1 g |
| **Rupture structurale `aero.gMax`** | **10,5 g** | **10,5 g** | **3,75 g** |
| Coque | 480 K | 480 K | 400 K |
| Hauteur du point de référence au-dessus des roues (`GEAR`) | 1,08 m | | 1,59 m |

Choisir un avion : écrire `settings.vessel` ; le contrôleur appelle `switchVessel` **au pas de vol suivant, temps en
marche**. La première fois, `onJetStart` appelle `tools.lineUp()` (piste la plus proche à moins de 60 km, Edwards à
défaut), manette 0, `flightMode = "plane"`. F / ⇧F gardent un avion en mode avion.

---

## 2. Le modèle de vol

### 2.1 État, repères, hauteurs

L'état de l'avion est la pose de la caméra (float64). Près de la Terre, `flyHome` (`controller/motion.ts`) intègre dans
le repère cartésien « home » (unités M et c) ; l'aérodynamique et le train travaillent en SI. Axes de l'appareil :
x à gauche, y en haut, z vers le nez. L'attitude tourne par `pilot.omega` (commande en vitesse angulaire).

| Grandeur | Datum |
|---|---|
| `camera.jetFigures().h`, `camera.geoNow().alt`, `jetModes.alt`, `apSet({ alt })` | **au-dessus de la mer** (hauteur ellipsoïdale − ondulation N du géoïde) |
| Atmosphère (US76) | au-dessus de l'ellipsoïde |
| `airFlight.cfg.agl` | hauteur du ventre au-dessus du relief |
| `airFlight.last.h` | au-dessus de l'ellipsoïde (**pas l'AGL**) |
| ILS, terrain du GCAS | au-dessus de la mer, contre l'`elev` de la piste et le relief − N |
| **AGL** | `__bh.sys.heightOverGround("earth", fleet.pose(actif, t).X, t)` (`camera.airInfo()` n'a pas de champ `agl`) |

**Le sol sous l'appareil** (contact, train, AGL, autopilotes, GCAS) est celui des tuiles de relief au **niveau de contact** —
z 17 de l'IGN en France et dans les boîtes des sources nationales, z 14 ailleurs — **quelle que soit la caméra** (PLAN-J2 J2-2,
12 nov. 2026) : sous 1 500 m du sol, le monde tient ces tuiles autour de l'appareil même quand la vue extérieure ou libre est loin
(avant, la caméra à 1,5 km, le sol sous l'appareil pouvait tomber d'un ou deux niveaux, des mètres sur une pente). Quand la caméra
est à bord, c'est exactement le sol dessiné. Depuis le même jour, l'appareil que **suit la caméra libre** (trafic, ailier, autre joueur)
a son sol tenu de même ; les autres appareils lisent le sol dessiné. `__bh.renderer.earthTiles.contactAt(lat, lon)` dit d'où vient le
sol sous un point.

### 2.2 Les forces (à chaque sous-pas, `motion.ts` `accAt`)

- **Gravité** (`gravityHome`).
- **Aérodynamique** — F-35 : faces de la boîte newtonienne, `cdA0`, traînée transsonique et d'onde ; aile en deux
  moitiés, chacune avec son incidence, son décrochage, son dièdre ; Prandtl–Glauert sous Mach 0,8, Ackeret au-dessus
  de 1,2 ; effet de sol. Haute incidence du F-35 : CL max 1,74 à 35°, rupture en tangage, masquage de la dérive, buffeting
  de 18° à 32°. Volets +0,45·volets au CL ; aérofrein −65 % de portance et de la traînée ; train : traînée.
  **A320** : `a320Forces` remplace tout cela ; ses moments de gouvernes sont retirés et remplacés par une limite
  d'autorité (`a320Authority` : accélérations angulaires maximales aux débattements pleins), les dérivées de stabilité et
  d'amortissement agissant toujours. Portance ajustée (×1,077 + incréments de becs et volets) pour retrouver les vitesses
  de décrochage d'Airbus (doc : à 0,4 kt près).
- **Poussée** : `engineNow × thrustMax × jetThrust`. F-35 : `dryThrust(mach, σ)`, **0 réservoir vide** ; postcombustion
  `wetRatio` ; avec la soufflante de sustentation ×184/120. **Le ralenti du F135 (`idle: 0.05`) n'est jamais lu : manette
  0 = poussée 0.**
- **Train** (`gear.ts`) : jambes ressort-amortisseur progressives, adhérence des pneus par glissement, freins
  antidérapants, roue avant directrice ; train pas entièrement sorti → patins de ventre. **Au repos** (`motion.ts`, `still`) : sur toutes ses
  roues, manette à 0, moins de 0,05 m/s **dans le plan du sol** (et moins de 0,5 m/s de côté vertical), sans tourner — l'appareil est alors
  tenu par le sol (`ourLanded`) et l'on peut en descendre (⇧K). Depuis le 15 nov. 2026 : la vitesse en 3D était testée, et après le roulage
  d'un ILS une vitesse verticale résiduelle de −0,29 m/s (les jambes le replacent sur le sol sans la corriger) l'empêchait toujours —
  l'avion glissait de 0,27 m/s freins serrés, la sortie refusée (e2e `parcours-debarquer`, PLAN-J6 J6-3).
- **Vent** (`wind.ts`) : profil en loi de puissance, turbulence de Dryden et rafales, graine par vol ; actif si
  `wind > 0` (défaut 1, 4 m/s) ou météo non « fair ». Dans Météo → Sur mesure, le cisaillement ajoute
  progressivement la vitesse choisie entre le sol et 300 m, même par vent moyen nul. Mettre rafales ou turbulence
  à zéro coupe la contribution correspondante dès le prochain calcul de vent.

### 2.3 L'ordre d'une image (`flyShip`, `controller/piloting.ts`)

1. Retour immédiat si en pause.
2. Vent ; commandes du pilote (le G-LOC les annule) ; pas courts du pont : décollage court, appontage, catapulte.
3. En l'air : accélération du temps plafonnée à ×4 ; `dtPilot`.
4. Systèmes de l'A320 ; maintiens du jet (`jetStep`) ; FMGC de l'A320.
5. Missions, repère ILS, GCAS, STOVL.
6. `airCtx` construit sur l'échantillon d'air **de l'image précédente** ; `pilot.step`.
7. Rotation de l'attitude ; direction de la roue avant ; spoilers sol et freins ; train.
8. `fall` → sous-pas de `flyHome` (Verlet en vitesse), au plus `subCap` = 400 × image/16,7 ms ; **4 ms à moins de 12 m du sol**.
9. Couple du train ; `airAfter` (chaleur, charge, rupture, moment aérodynamique — une fois par image) ; carburant.

### 2.4 Pause, gel, accélération

En pause (`animate = false`) rien ne bouge. `__bh.freeze(true)` + `__bh.step(dt)` font avancer la simulation à pas
fixes sans rien dessiner. **Accélération ×4 au plus dans l'air** (q > 1 Pa). Au sol à l'arrêt, l'avion est porté par
la Terre. Un crash en solo met la partie en pause (§5.3).

---

## 3. Les commandes

### 3.1 Clavier (codes physiques ; AZERTY entre parenthèses)

| Action | Touche |
|---|---|
| Tangage piqué / cabré | W / S (Z / S) |
| Lacet | A / D (Q / D) |
| Roulis | Q / E (A / E) |
| Manette + / − (en débit : **0,6/s**, 0,15/s en précision) | Maj ou ↑ / Alt ou ↓ |
| Plein gaz / réduit | Z / X (W / X) |
| Postcombustion (F-35) · inverseurs (A320) | ⇧Z |
| Retour au vol stable (F-35) | ⇧X |
| AP · autothrottle (F-35) ; AP1 · A/THR (A320) | ' · ⇧' |
| STOVL (F-35B) · autofrein (A320) | ⇧B |
| Repoussage (A320) | Fin |
| NAV · panneau de plan de vol | ⇧M · ⇧O (par la touche physique : ⇧ et « , » sur AZERTY ; en vol, sur QWERTY, ⇧M est le NAV seul — avant le 13 nov. 2026 il ouvrait aussi les réglages, audit FX-13) |
| Volets : F-35 0 → ½ → plein ; A320 0 → 1 → 2 → 3 → FULL | P |
| Aérofrein | ⇧P |
| Train (8 s par sens) | G |
| Décollage · atterrissage automatiques (sur une piste : le décollage automatique ; près d'un porte-avions : opérations de pont du B, catapulte et brins du C ; ailleurs, F7 : l'approche ILS sur la piste la plus proche) | U · F7 |
| Tout relâcher — la mission, le maintien, et sur un avion ses modes : approche (ILS, pont), course au décollage, formation, interception, orbite, suivi de terrain, ravitaillement, NAV, AP et A/THR (l'A320 par son FCU) ; ce qui est coupé est dit | Retour arrière |
| Éjection du F-35 (la poignée : deux fois en 2 s — depuis le 1ᵉʳ déc. 2026, W5, leçon 15) | ⇧ Retour arrière ×2 |
| Scanner (depuis le 18 déc. 2026, PLAN-SCANNER-AAA) : appui court, une onde révèle la vue dans son mode ; deux appuis, le scan tenu (un appui l'éteint) ; maintenu, la roue des cinq modes — structure, chargement, relief (courbes, pentes, et le sol face à la hauteur de l'avion : rouge au-dessus, ambre à moins de 150 m dessous), identification (le trafic étiqueté), espace. Il ne touche à rien du vol ; Retour arrière l'éteint. **@** seul reste les leurres du F-35 | ⇧@ (la touche à gauche du 1 sur un Mac ; `IntlBackslash`) |

Les touches de vol sont tout ou rien (±1). Manette de jeu du F-35 (`input/jetpad.ts`) : stick gauche tangage et roulis,
RT/LT manette, LB/RB palonnier, L3 postcombustion, croix train, volets, leurres, aérofrein. Celle de l'A320 (la même, en
avion de ligne — audit FX-07, 13 nov. 2026 ; [HOTAS.md](HOTAS.md)) : sticks, gâchettes et palonnier pareils, A A/THR, X
l'autofreinage, Y le repoussage, L3 les inverseurs, Menu l'AP ; ni canon, ni arme, ni verrouillage. Levier HOTAS : absolu, cran
de ralenti à 4 %, repris seulement quand il croise la valeur courante ; le bouger **désenclenche l'autothrottle** ; sous
95 %, la postcombustion s'éteint.

### 3.2 Lois de commande (`pilot.ts`)

La loi avion exige le mode `"plane"`, **q > 300 Pa** et aucun maintien.

- **F-35, loi normale** : le stick commande un facteur de charge — 1 g au neutre, +`f35GLimit` plein arrière (défaut 7,
  réglage 5–9), −3 g plein avant — borné par une consigne d'incidence (35° à mi-course, 50° plein arrière ; la plus
  stricte gagne). Lâché : 1 g, puis pente et inclinaison tenues. **4 g au plus train sorti.**
- **F-35, loi directe** (`f35Law: "direct"` ou niveau manuel) : le stick donne une accélération de gouverne, avec un
  trim automatique lent ; vrille possible.
- **Niveaux d'assistance** (`f35Assist` : manual, realistic, assisted, beginner) : les niveaux assistés ajoutent un
  autothrottle, plafonnent l'incidence à 20° et forcent le GCAS.
- **STOVL** (`f35/stovl.ts`, F-35B) : actif sous 65 m/s, relâché au-dessus de 80 m/s ; le stick commande la vitesse
  sol, les touches de manette la vitesse verticale (±4 m/s) ; lâché, le point est tenu.
- **A320** (`a320/fbw.ts`) — loi normale : le stick commande un facteur de charge +2,5/−1 g (+2/0 g volets sortis) ;
  lâché, pente tenue, inclinaison tenue jusqu'à 33° ; roulis 15°/s ; inclinaison max 67° (45° en protection) ; tables
  α prot / α max par Mach et configuration ; α floor de 9,5° en lisse, 15° en CONF 1 et 2, 14° en CONF 3, 13° en FULL ; protection de grande vitesse ;
  assiette +30°/−15° ; mode arrondi sous 50 ft en manuel ; THS automatique en l'air. Lois alternée et directe selon les
  pannes (`failures.ts`). Au sol : loi avion générique.
- Trim : aucun pour le pilote du F-35 (la loi directe se trimme seule) ; THS automatique pour l'A320.

---

## 4. Les systèmes

### 4.1 F-35

- **Arbitre des automatismes** (`controller/guidance.ts`, depuis le 8 déc. 2026 — [PLAN-VERIFICATION-REELLE](PLAN-VERIFICATION-REELLE.md)
  V2, décision D1) : une table `GUIDANCE` des 15 automatismes qui volent la trajectoire (`ils`, `deck`, `trap`, `cat`, `sto`,
  `rwy`, `aar` — rendez-vous en attente compris —, `form`, `icpt`, `warAuto`, `aero`, `orbit`, `hold`, `break`, `recover`) ;
  chaque fonction qui en engage un demande d'abord **`guidanceRefusal(id)`** — qui peut le lancer : pas après l'éjection, pas
  sur un autre appareil que le F-35 pour ceux du F-35 (message de la table, `refusal`), pas sur l'autre version pour ceux du
  porte-avions (`variant` : `deck`/`sto` au B, `trap`/`cat` au C), pas au roulage au sol pour ceux qui ne volent qu'en l'air
  (`airborne` : `aar`, `icpt`, `aero`, `orbit`, `hold`, `break`, `recover` — depuis le 9 déc. 2026, V11 ; prouvé par
  FLT-8 ; et, au sol en roulant, le pas du jet les coupe tous, `releaseAirborne`, « Coupé — au sol : … » — avant, seuls
  la formation, l'interception et le ravitaillement l'étaient ; les deux appontages, `trapLand` et `deckLand`, refusés
  sur un pont, posés ou au roulage, « Appontage : en vol », et la course de décollage `runwayTakeoff` cédant sur un pont
  à `deckTakeoff` — depuis le 9 déc. 2026, V11 lot 4) —, **avant de rien lire, placer ou changer**, puis, ses
  conditions tenues, **`takeGuidance(id)`**, qui coupe tous les autres (le dernier ordre gagne). Les maintiens sous eux
  (`jetToggle`, `navToggle`/`routeFlyTo`, `tfStart`) demandent `ejectedRefusal` : rien ne s'engage sur l'avion abandonné. Sur l'A320 restent permis `ils`
  (son APPR, `a320App`, lu par le même propriétaire) et `form` (la formation d'un salon vole tout appareil qui vole) ; `rwy` est
  au F-35 (l'A320 a son propre décollage, `a320To`). Les fonctions d'un vaisseau (autopilotes orbitaux, tenues d'attitude,
  RCS, récupération spatiale) sont refusées à un avion par une seule commande, `controller/pilotcmd.ts`, quelle que soit
  l'entrée : touches, hub, HUD, roue ou TARS. Avant le 8 déc. 2026 (V10), le « engager » du hub et le HUD les posaient sur
  le F-35. C'est prouvé par FLT-7. **⌫** (`releaseAircraft`) et le changement d'appareil
  (`clearAircraftModes`) lâchent la même table (`releaseGuidance`), puis le suivi de terrain, la NAV, les tenues et, sur l'A320,
  son AP/A/THR et **ce qui est armé** (NAV, LOC, APPR : le cap tiré les désarme — depuis le 8 déc. 2026, V6 : une NAV armée
  survivait à ⌫ et reprenait l'avion ; au changement d'appareil, en silence, par `Fmgc.letGo`, depuis le 8 déc. 2026, V10 :
  avant, `clearAircraftModes` ne touchait pas au FMGC et l'A320 repris après un tour en F-35 revolait sur son AP1 et sa NAV
  armée) ; sur l'A320, « voler vers » sans plan préalable **arme vraiment la NAV** (la FMGC lit le
  plan tel qu'il est au moment de l'appui, `lnavNow` — avant, « NAV armed » était dit et l'avion gardait son cap) ; le changement d'appareil remet aussi la manette au ralenti dans ses deux branches (V4 : la branche « placé par la
  page » la gardait — vu dans l'explorateur, crochet de la page neutre). Compositions voulues (`guidanceComposed`) : l'interception
  de rendez-vous de son propre ravitailleur (`icpt.id === cmb:<tanker>`), l'autopilote de guerre pendant son propre atterrissage
  (`warAuto.landing` + `ils`/`trap`/`deck`) ; son approche refusée — le F-35B trop lourd pour le stationnaire au-dessus du pont,
  les données du terrain pas encore là — est redemandée toutes les 5 s (depuis le 9 déc. 2026, V11 lot 5 : demandée une seule fois,
  le refus laissait l'autopilote de guerre voler sans fin). Prouvé sur le vrai contrôleur par l'explorateur (`bun run check:explore`, FLT-1..6,
  **six mondes** depuis V4 : en vol, en mission de guerre, au-dessus du porte-avions en F-35B et en F-35C, sur son pont, sur la piste ; et dans chacun
  les ordres qui doivent s'engager), et la preuve elle-même mesurée par le banc de mutation (`bun scripts/mutate.ts`, §5 sexies
  du plan).
- **Carburant** (`f35/engine.ts` `fuelFlow`) : sec 0,81 lb/lbf/h × (1 + 0,25 M), incrément de postcombustion 4,5,
  plancher de ralenti 0,12·σ kg/s. **Calcul** : ≈ 37 min plein sec, ≈ 10 min pleine postcombustion au niveau de la mer.
  `fleet.fuel.f35` [kg] ; `f35InfiniteFuel` ; chaque placement remplit les réservoirs.
- **Vol stationnaire** : ≤ 0,95 × 184 kN / g ≈ **17,8 t** — le F-35B doit brûler ≈ 3,1 t avant un appontage vertical.
- **Train** : `gearDown` / `gearExt` (8 s) ; seul `gearExt ≥ 1` porte. Train automatique quand `autoGear` (défaut faux)
  ou un autopilote d'entrée, d'atterrissage, de décollage : sorti sous **600 m AGL et 250 m/s**. `setGear` refuse sur le
  ventre, refuse de rentrer au sol, refuse en automatique. **Aucune vitesse limite train** (le 250 kt de
  `aviation/en/f35.md` n'est pas appliqué). Alarme train (`game/gear-warn.ts`, le mode 4A du GPWS, comme la voix EGPWS de l'A320) : rentré, sous 152 m sol et
  98 m/s (le Ranger et la navette, qui planent plus vite : 200 m/s), en descente, hors montée initiale (du décollage à 457 m sol). **Manette 0 sur toutes les roues
  = freinage automatique.** Roue avant : min(60°, 5,2/v). Spoilers sol au toucher manette 0.
- **Volets** 0 / 0,5 / 1, **aérofrein** 0 / 1 : aucune vitesse limite.
- **Maintiens du jet** (`game/jet.ts`, `controller/jet.ts`) — disponibles en mode avion, en l'air, sans roulage, sans
  `pilot.auto` :
  - **AP** : altitude = l'altitude mer courante arrondie à 10 m ; vitesse verticale 0,1/s × écart, ≤ 40 m/s, pente
    ≤ 12° ; cap : inclinaison 2,5 × écart, ≤ 30°. Le stick vole à travers les maintiens ; lâché, la nouvelle altitude ou le
    nouveau cap est tenu.
  - **A/T** : tient la vitesse vraie courante ; les touches de manette changent la consigne de 10 m/s par seconde ;
    toute autre écriture de la manette le désenclenche.
  - **`apSet({ alt [m mer] 0–20 000, hdg [rad], spd [m/s] 30–700, ap, athr })`** : rappelable sans risque.
  - **`jetToggle("ap" | "athr" | "ab")`** : **bascule**, refusée hors mode avion ou au sol.
  - Priorité des modes : GCAS → récupération → route → ravitaillement → interception → appontage → ILS → patrouille →
    orbite → visée. Autres modes : orbite, hippodrome, suivi de terrain 100/150/300 m, ravitailleur, NAV (LNAV/VNAV).
- **ILS** (`game/ils.ts`) : IAF 18,5 km, FAF 9,3 km, pente 3°, hauteur de décision 60 m (remise de gaz à plus d'un point
  d'écart), arrondi à 14 m ; `vApp = √(2mg/(1,225·S·1,0)) + 4` (**calcul** ≈ 92 m/s pleins, ≈ 81 m/s à 16 t). Toute
  action sur le stick ou la manette le passe en manuel.
- **GPWS** (tous les avions) sous 3 000 m AGL. **Auto-GCAS** : ressource à 5 g, marge 45 m + 0,12·V ; armé seulement
  **train rentré**, sans ILS, patrouille, STOVL, appontage ni autopilote de pont, hors loi directe. **ACAS** : approche la
  plus proche < 150 m dans 8 s.
- **Porte-avions** (`ford` : catapultes, 3 brins, pont oblique 8,8°, pente 3,5° ; `kiev` ; `implacable`). F-35C :
  catapulte 72 m/s en fin de course, puis 250 m et 150 m/s tenus ; course du brin 100 m à ≤ 4,5 g ; notes de l'officier
  d'appontage. F-35B : appontage vertical ; décollage court sur `150 m × (m/20,9 t)²`, rotation à 52 m/s.
- **Ravitaillement en vol** (`game/aar.ts`) : TEXACO 11 à 7 000 m, 210 m/s ; capture à moins de 0,42 m de l'axe du panier,
  entre 0,25 et 2,6 m/s ; 20 kg/s ; modes level, auto, assisted, manual. Le TCAS du ravitaillé est en **TA ONLY** pendant
  toute la session (jonction, pré-contact, contact, dégagement) et **depuis le 24 novembre 2026** le reste après sa fin,
  tant que le ravitailleur est à moins de 2 NM et de 1 200 ft (ou absent de l'image moins de 5 s) : la session finit à
  quelques mètres derrière et sous lui, et un « Descend, descend! » tombait contre lui juste après le départ
  (`radar/tcas.ts` `aarTaOnly`, `controls.aarTaHold`). (`controller/refuel.ts` est le ravitaillement des vaisseaux.) La loi des derniers mètres (`controller/aar.ts` `aarJet`, `AAR_LAW`, état du code au 21 novembre 2026,
  d97a6ee4) :
  - **Visée** : la pointe à `d` m derrière le panier sur l'axe du tuyau (verrouillé : derrière le point de rencontre). Auto
    (`aimDistance`) : pré-contact 5 m ; tentative après 1,5 s stable, autorisé, ravitailleur hors virage, visée **−2,5 m**
    (au-delà du panier), `d` mené à 1,1 m/s sous 8 m (3 m/s plus loin), et au plus √(2 × 0,4 × reste) + 0,3 m/s depuis le
    9 déc. 2026 (la visée ralentit pour que le jet, qui ne freine qu'à la manette, s'arrête avec elle) ; **abandon**
    (retour 5 m, nouvel essai à +3 s) si
    l'écart à l'axe dépasse 1,2 m **ou** si la pointe passe le plan du panier de plus de 0,6 m sans verrouiller
    (`along < −0,6`) ; verrouillé −2,7 m ; plein 6 m ; breakaway 19 m ; départ 30 m. Libre, la visée jamais plus de 3 m
    devant la pointe.
  - **Assisté** : les systèmes ramènent `d` au pré-contact à 3 m/s jusqu'à `arrived` (pré-contact atteint à 5 cm près,
    ou manette touchée) ; ensuite la manette déplace `d` à 1,4 m/s (plein débattement), bornée autour de `a`, la
    position de la pointe sur l'axe (libre : son écart au panier ; verrouillé : −enfoncement) — libre
    [max(−2,5 ; a − 1,5) ; a + 1,5] m (a − 2,5 avant le 9 déc. 2026), verrouillé [max(−7,5 ; a − 1,5) ; a + 1,5] m, 60 m au plus ; après un
    breakaway ≥ 18 m. Le manche décale la ligne (0,8 m/s en roulis, 0,6 m/s en tangage, ±2 m,
    retour à 0,4/s lâché). En auto, la manette passe en assisté, le manche au-delà de 0,5 en manuel.
  - **Décalage de la pointe** : l'assiette **et la dérive (lacet)** de l'avion par rapport au ravitailleur, lissées sur
    4 s, placent la pointe de la perche (6,9 m devant, 0,95 m à droite).
  - **Correction fine** (`trim`) : l'écart résiduel latéral et vertical de la pointe intégré à 0,05/s, borné à
    **±0,8 m**, seulement libre, sous 12 m de visée, à moins de 3 m de la visée le long de l'axe et à moins de 1 m/s de
    vitesse verticale relative.
  - **Sous 15 m** (`close`) : en travers, la loi de formation (`wC` 0,6 rad/s, 3 m/s au plus, en avance sur la
    vitesse latérale du pod) ; **en vertical, un PD amorti** sur la vitesse verticale instantanée — `vz = vz_ravitailleur
    + clamp(wU·(écart − kDz·(vz_rel − vz_cible)) + vz_cible, ±vU)` avec `wU` 0,55/s, `kDz` 1,6 s, `vU` 2,5 m/s ;
    `vz_cible` = vitesse verticale du pod (lissée 0,5 s, ±2 m/s) + celle du panier libre (lissée 0,35 s, ±0,8 m/s : la
    montée par l'onde d'étrave, la dérive ; 0 verrouillé) —, convertie en pente bornée à ±12° (`JET.gammaMax`) ; le long
    de l'axe, la manette elle-même sur la vitesse sol (PI : vitesse demandée 0,35/s × écart, 2,5 m/s au plus, **1,4 m/s**
    sous 8 m ; `kTp` 0,25, `kTi` 0,035/s, intégrale 0,05–0,98), sans aérofrein. Au-delà de 15 m, la loi de formation
    avec ses intégrateurs.
  - **Le ravitailleur** vole droit et à plat tant que le receveur est au stade `hose`, jusqu'à la fin du ravitaillement
    (départ compris).
  - **HUD** (`symbology.ts` `drawAar`) : en **assisté**, une ligne sous le carburant, à la couleur du feu du pod :
    `CLEARED` → « {gaz+} / ↑ TO CLOSE », `CONTACT` → « {gaz+} / ↑ PUSH IN », `FULL` / `DEPART` → « {gaz−} / ↓ TO BACK
    OUT », `BREAKAWAY` → « {gaz−} / ↓ BACK OFF » (FR : POUR ENTRER, POUSSER, POUR RECULER, RECULER) ; {gaz+} et {gaz−}
    sont les touches réglées (`input/bindings.ts` `heldCode("throttleUp" / "throttleDown")`, ⇧ et Alt par défaut ;
    étiquette mise en cache, recalculée au changement de touche). Le panier du HUD, les tuyaux et les feux des pods
    sont placés par `globeMap` comme le ravitailleur (WGS84), la hauteur du receveur dans le repère du combat étant
    sa hauteur ellipsoïdale (`combatPlayer` : `altitudeOver`).
  - `c.aarModeNow()` donne le mode actif (`level` résolu). **Non revolé par e2e depuis d97a6ee4** (ouvert).
- **Pannes** : aucune panne électrique, hydraulique ou moteur pour le F-35 (`game/systems.ts` ne couvre que les
  vaisseaux) ; seulement le G-LOC et les dégâts de combat.
- **U / F7** : sur une piste, U fait le **décollage automatique** du F-35 (`controller/runwaytakeoff.ts`, `RWY_TAKEOFF` :
  roulage plein gaz + PC, axe à la roue avant, rotation à 67 m/s, montée à ~8 m/s, maintiens à 110 m/s et 100 m —
  terrain + 1 500 m, cap de la piste, 210 m/s, PC coupée —, GCAS désarmé pendant `rwyRun` ; **depuis le 15 novembre 2026**
  `apSet` pendant `rwyRun` arme ses cibles dans `rwyRun.sel` — les maintiens à la fin du décollage —, `jetToggle("ap"/"athr")`
  y répond sans engager : engagés pendant le roulage, leurs reprises au manche (CWS) prenaient les entrées du décollage pour
  celles du pilote et recalaient l'altitude tenue sur la hauteur du moment, ~100 m — e2e `takeoff-armed`) ; avant le 11 novembre 2026
  il lançait le décollage orbital, refusé (poussée/poids 0,59 < 1,05). Sur un pont : le décollage court ou la
  catapulte (`deckTakeoff`). **Depuis le 13 novembre 2026** (audit FX-02, e2e `aircraft-autokeys`) : **F7** loin d'un
  porte-avions engage l'**approche ILS** sur la piste la plus proche (150 km au plus, `ilsStart` — l'A320 par son FMGC),
  ou dit pourquoi pas ; **U en l'air** est refusé et dit (« Déjà en l'air ») ; l'**A320** ne décolle pas par U (« à la
  main ou par son FMGC »). Ni U ni F7 ne vont plus jamais à l'autopilote orbital des vaisseaux, qui refusait aussitôt et
  **coupait la manette** — en vol (avant : F-35 et A320, manette 0,6 → 0). TARS passe par la même action.

### 4.2 A320

- **FADEC** (`a320/fadec.ts`) : crans du levier ralenti 0, CL 0,6, FLX/MCT 0,78–0,83, TOGA ≥ 0,95 ; montée en régime
  JSBSim × 1,6 ; FLEX depuis le MCDU ; inverseurs tout ou rien. A/THR : THR CLB, IDLE, SPEED, RETARD, A.FLOOR, TOGA LK ;
  il ne fonctionne qu'entre IDLE et CL (le cas « MCT moteur en panne » n'est pas fait). La limite du levier n'est
  appliquée que par le FMGC (dans le FADEC, `min(n1Cmd, max(levier, n1Cmd))` vaut `n1Cmd`).
- **FMGC** (`a320/fmgc/fmgc.ts`, colle `controller/a320ap.ts`) : **AP1/AP2 s'enclenchent au sol ou ≥ 5 s après le
  décollage et ≥ 100 ft radiosonde** ; le stick au-delà de 0,5 le déconnecte. Latéral : HDG/TRK (2,5°/° d'écart, ≤ 25°),
  NAV (LNAV du jeu ; passer l'IF d'une arrivée publiée en NAV enclenche l'approche — PLAN-APPROCHES AP3), LOC*/LOC, RWY/ROLL OUT. Vertical : SRS/CLB/OP CLB, DES/OP DES, ALT*/ALT, V/S, FPA, G/S, LAND sous
  400 ft, **FLARE à 50 ft seulement avec l'AP**, ROLL OUT. Remise de gaz à l'appui sur TOGA, en approche ou avec LAND
  engagé (une seule fois ; gardée au sol jusqu'au décollage pour un touch-and-go). Phases (`Fmgc.phase`) : preflight,
  takeoff, climb, cruise, descent, approach, go around, done. Le vol passe en done une fois posé sous 30 kt, depuis toute
  phase de vol. La machine déclarée est `src/verify/machines/a320-phases.ts`, explorée par `a320-phases-explore`.
  EXPED ne fait que renommer ; `cstr`, la
  contrainte d'altitude du plan, arrête une montée ou une descente gérée avant l'altitude du FCU (ALT CST*, puis ALT CST), et le mode reprend
  une fois le point passé. Vitesse gérée : V2+10 au décollage, 250 kt sous FL100, ECON (indice de coût 30),
  vitesses d'approche par configuration. FCU par code : `spdTurn/Push/Pull`, `hdgTurn…`, `altTurn…`, `vsTurn…`,
  `ap1Toggle`, `athrToggle`, `locToggle`, `apprToggle`… (SPD 100–399 kt, ALT 100–49 000 ft).
- **ND** (`a320/du/nd.ts`, `nd-data.ts`) : le plan (vert, l'arrivée publiée comprise), les terrains, le trafic, la carte du
  terrain au sol ; **l'approche** (PLAN-APPROCHES AP3c) — engagée, sinon celle de la destination — : sa piste (blanc), son axe
  de finale sur 10 NM (pointillés blancs), sa remise de gaz (pointillés cyan) ; en ROSE LS, le cap et l'indicatif/fréquence du
  localizer réel (« IGWQ 111.70 »), cap vrai.
- **Systèmes** : les 13 fichiers de systèmes JSBSim de FlightGear (1 102 composants) et le Nasal porté (électricité,
  pneumatique, hydraulique, carburant, ADIRS, APU, feu) sur un même sac de propriétés. Démarrages `a320Start` :
  `cold`, `apu`, `ready` (défaut) ; `air` en vol. Hydraulique : vert, bleu, jaune ; train sur le vert, roue avant et
  freins alternés sur le jaune ; sortie par gravité 25 s. ECAM porté (doc : 759 messages).
- **Configurations** : 1 = 18/0, 1+F = 18/10, 2 = 22/15, 3 = 22/20, FULL = 27/35 (becs/volets, en °) ; becs 1,0°/s,
  volets 1,17°/s (≈ 30 s jusqu'à FULL). `airFlight.cfg.flaps` = levier / 4.
- **Spoilers et freins** : aérofrein = spoilers 2–4 jusqu'à 40° ; spoilers sol 50° (`a320/spoilers.ts`, FCOM) — manettes au ralenti,
  roues au sol, ils sortent **s'ils sont armés** (au-dessus de 72 kt : atterrissage ou décollage interrompu) ou **avec les inverseurs** ;
  sinon ils restent rentrés, et l'autofrein ne freine pas. Armer : tirer le levier d'aérofrein, la roue (Aérofreins › Armer les
  spoilers sol), la console Crew ou TARS ; l'approche automatique, le décollage facile et le niveau assisté les arment seuls. Ils tiennent
  pendant un rebond ; remettre des gaz ou désarmer les rentre ; autofrein LO 1,7, MED 3,0, MAX m/s² ;
  manettes au ralenti sous 40 kt, l'avion freine de lui-même au roulage, **même autofrein armé** (`a320/fcs.ts` `idleBrakes`). 40 kt est la vitesse
  sous laquelle l'autofrein ne s'engage plus ; engagé avant, il garde sa décélération jusqu'à l'arrêt. S'il ne s'est pas engagé (spoilers non armés),
  l'avion roule libre au-dessus de 40 kt, puis ce freinage arrive en 1,5 s. Sans autofrein, le ralenti freine à toute vitesse ;
  frein de parc `a320Park`.
- **Sol** : repoussage (`a320/pushback.ts`, port d'Autopush ; touche Fin), services (escaliers, GPU, camion de
  carburant 1 000 kg/min, cales…), roulage par le réseau OSM de l'aéroport (`controller/a320taxi.ts`). ⌫ ne touche pas au
  tracteur : le repoussage est un service au sol (Fin l'arrête). Changer d'appareil l'arrête, barre de remorquage laissée en
  place : depuis le 8 déc. 2026 (V6), l'A320 repris après un tour en F-35 n'est plus repoussé tout seul. Le frein de parc
  ou les cales tiennent l'avion au ralenti, et les services se retirent dès qu'il roule. C'est prouvé par
  `tests/verify/a320-ground-explore.test.ts` (GRD-1…5).
- **Pannes** : 76 (`a320/failures.ts`) — moteurs, feux, hydraulique, électricité, calculateurs, données air, pressurisation,
  pneumatique, carburant, train, APU ; déclenchées `now`, `v1`, `takeoff`, `random`, `ias` : `camera.a320Fail.arm(id, when)`.
- **Masse** : 56,8 t + carburant ; la ZFW du MCDU ne change ni la masse ni le centrage ; « Préparer un vol » plafonne le
  carburant à 8 t.

---

## 5. Définitions et limites

### 5.1 Ce qui est appliqué

| Limite | Valeur | Source |
|---|---|---|
| Facteur de charge F-35 | +`f35GLimit` (7) / −3 g ; 4 g train sorti | `controller/piloting.ts` |
| Facteur de charge A320 (loi normale) | +2,5 / −1 g (+2/0 volets) | `a320/fbw.ts` |
| **Rupture structurale** | accélération totale (aéro + poussée) > `aero.gMax` pendant 0,25 s : F-35 10,5 g, A320 3,75 g | `flightair.ts` |
| Incidence F-35 | 50° (loi normale), 20° assisté ; décrochage de l'aile 25,8° | `vessels.ts` |
| Vitesse et Mach F-35 | pas de VMO ; poussée qui s'effondre au-delà de Mach 1,6 sec / 1,8 PC ; la coque atteint 480 K vers Mach 2,0 au niveau de la mer, 2,7 à 11 km (calcul) | `f35/engine.ts` |
| Enveloppe F-35 (doc) | Mach 1,6 à 11 km, plafond 54 500 ft, décrochage 116 kt | `tests/f35-envelope.test.ts`, [F35.md](F35.md) |
| VMO / MMO A320 | loi : 350 kt codé en dur, Mach 0,83 ; écrans : VMO 350, MMO 0,82 | `a320/fbw.ts`, `a320/du/data.ts` |
| **Toucher** | taux de chute `c = settings.crashSpeed` (**4,5 m/s** par défaut) : ≤ ⅔c posé, ≤ c dur, au-delà écrasé ; F-35C : au moins 8 m/s ; `gearForgiving` ×3 | `gear.ts`, `motion.ts` |

### 5.2 Ce qui n'est pas appliqué (alarmes seulement, ou rien)

- Aucune vitesse de train, de volets ni VMO n'endommage un avion. L'A320 n'a que des alarmes ECAM (VLE 284 kt, VFE + 4 kt,
  survitesse) — **choix de Sam (11 novembre 2026) : laissé ainsi**, comme les masses ci-dessous.
- Aucune masse maximale (MTOW, MLW) vérifiée.
- Le F-35 n'a pas de pannes de systèmes hors des **dégâts de combat** (depuis le 1ᵉʳ déc. 2026, W4 : moteur en feu ou en panne, aile,
  gouvernes, fuite, train — leçon 14), actifs seulement avec `settings.damage`.

### 5.3 Perte de l'appareil

- Coque plus de 1,5 m sous le sol avec une chute > 0,5 m/s (« crashed into … off its gear ») ; basculement ; chaleur,
  charge, pression ; collision en vol dans une salle réseau (même sans `damage`).
- Un atterrissage sur le ventre bloque le train mais n'est une perte que si le verdict est « écrasé ».
- `airFlight.failure` donne la raison. **En solo : `animate = false` et l'écran de perte** (reprendre, sans dégâts,
  recommencer) ; en salle : nouvel alignement sur la piste après 4 s. `settings.damage = false` rend `crashed()` inerte.

### 5.3 bis Sur l'eau (30 déc. 2026, [plan](PLAN-CE-QUI-FLOTTE.md), `controller/afloat.ts`, `sea/float.ts`, `sea/hulls.ts`)

Jusque-là, la mer portait les roues comme une piste. Elle est maintenant de l'eau pour l'A320, le F-35, la navette, le Ranger et le Lander, là où le jeu **sait** qu'il y en a : eaux du décor, ou fond mesuré à
plus de 30 cm. Un terrain bas dont rien n'est connu reste du sol, une piste aussi, même au ras de la mer.

| Limite | A320 | F-35 | Navette |
|---|---|---|---|
| Descente au contact | 4 m/s | 3 m/s | 3 m/s |
| Vitesse sur l'eau | 82 m/s | 75 m/s | 95 m/s |
| Inclinaison | 5,7° | 6,9° | 5,7° |
| Nez, au-dessus de 25 m/s | jamais sous l'horizon | pareil | pareil |
| À flot | 25 min | 3 min | 4 min |

- **Dans les limites** : il glisse, ralentit, flotte à sa ligne et suit les vagues dessinées ; il se remplit, puis coule (perdu). Ses moteurs ne repartent pas. **Au-delà** : il se brise, perdu.
- Les limites de l'A320 entourent l'amerrissage du vol US Airways 1549 (3,8 m/s de descente, 64 m/s ; rapport NTSB AAR-10/03). **Les durées à flot, et tout ce qui touche au F-35 et à la navette, sont des estimations.**
- **La recette, A320** : train rentré, volets à mi-course, 68 m/s, 5 m/s de descente ; 3 m/s sous 45 m ; sous 9 m, manettes fermées et nez à 7° au-dessus de l'horizon. Il touche à 70 m/s et 1 m/s de descente. Les
  volets sortis en entier baissent le nez : sans arrondi, il pique dans l'eau et se brise.
- **La recette, F-35** : d'abord couper l'Auto-GCAS (Réglages › Jeu › F-35 › Auto-GCAS · Auto-ACAS) : train rentré, il prend l'eau pour le sol et tire avant elle. Puis train rentré, volets sortis, 68 m/s (nez à 14° de lui-même), 5 m/s puis 3 m/s de descente ; sous 15 m, 1,2 m/s jusqu'à l'eau, sans fermer les gaz.
- « Dégâts » coupés, rien ne se brise ni ne coule.
- **Sauvegarde** : une partie sauvée à flot revient avec l'eau déjà embarquée. Une partie d'avant le 30 décembre, posée sur la mer, revient à flot et entière : elle ne prend pas l'eau et ses moteurs tournent.
- **En salle** : les autres reçoivent la place et l'inclinaison réelles, donc voient l'appareil suivre la vague puis couler ; pas l'écume autour de sa coque.
- **Missions, exercices, leçons** : un amerrissage n'est pas un atterrissage. La tour n'envoie pas l'avion à un parking ; ni tracteur, ni services au sol, ni inverseurs, ni décollage facile ; une approche ILS
  s'arrête là, sans note.
- Éprouvé : ces deux recettes et le témoin du nez, volés au manche de 220 m jusqu'à l'eau par le contrôleur réel sur une mer inventée (`tests/craft-afloat.test.ts`) ; les appareils à flot dans la vraie page (e2e
  `craft-afloat`) ; les deux recettes volées dans la vraie page le 30 décembre (e2e `ditching`). **Pas fait** : la navette n'a aucun essai à elle.

### 5.4 Approximations connues

Ralenti du F135 inutilisé ; `airCtx` en retard d'une image ; moments aérodynamiques appliqués une fois par image ;
décalages locaux plats (permis pour les distances) ; le « haut » du vent est radial, pas la normale géodésique ; le F-35C
reprend le maillage, le train et le crochet du B ; toutes les « IAS » de l'A320 sont des EAS (densité du niveau de la
mer) ; affichage TAT/SAT de l'A320 (corrigé le 11 novembre 2026 : SAT = l'air statique, TAT = T·(1 + 0,2 M²) en kelvins —
`airTemps`, `tests/a320-temps.test.ts` ; avant, la statique affichée comme TAT et divisée en °C pour la SAT) ;
commentaire de la loi alternée (« roll direct ») contredit par le code ; le plan A320 donne une corde moyenne de 4,19 m,
le code 7,68 m.

---

## 6. Piloter depuis `__bh`

Références : [BH-API.md](BH-API.md) (section « The aircraft's members »), recettes et pièges : [E2E-VOLS.md](E2E-VOLS.md) §5.

| Pour | Appel |
|---|---|
| Choisir le F-35 | `__bh.settings.vessel = "f35"` (et `f35Variant: "C"` au besoin), puis `waitFor('__bh.fleet.active === "f35"')` ; page gelée : 5 pas |
| Choisir l'A320 | `vessel = "a320"`, `a320Start = "cold" \| "apu" \| "ready"`, `__bh.refresh()`, `lineUp("Paris – Le Bourget")`, attendre `!!__bh.camera.a320Sys` |
| En l'air | `__bh.game.flyAt(lat, lon, aglM, capDeg, vitesse)` — hauteur sur le relief chargé à l'appel ; **train rentré, manette 0, AP coupé** ; volets et carburant remis par le placement ; vol bas : `placeLow` |
| Maintiens | quelques pas, puis `c.apSet({ ap: true, athr: true, alt, spd })` ; ou `if (c.jetModes.alt === null) c.jetToggle("ap")` puis les consignes |
| Manette | `c.pilot.throttle` (0…1) ; poussée réelle `c.pilot.engineNow` ; postcombustion `jetToggle("ab")` |
| Train | `c.gearDown = true; c.gearExt = 1; c.gearInit = true` (+ `settings.autoGear = false`) |
| Volets | `c.airFlight.cfg.flaps = 0 \| 0.5 \| 1` (A320 : levier/4), **après** le placement |
| Piste · poste | `lineUp(nom?, alongM)` (bout en service, face au vent) ; A320 : `await atStand("LFPG", "C07")`, `pushedBack()` |
| Porte-avions | `c.carrierSpawn("ford")`, sonder `c.carrierLand("ford", { x, z }).startsWith("On")` ; `c.carrierFinal("ford", d, v)` ; B : `deckLand`, `deckTakeoff` ; C : `catLaunch(0)`, `trapLand` |
| Décoller par script | envelopper `c.pilotInput` (tirer 0,8 au-dessus de 67 m/s), `throttle = 1`, `jetToggle("ab")`, attendre `!c.rolling && !c.ourLanded` |
| ILS | F-35 : `flyAt` dans l'axe, `gearDown = true`, `c.ilsStart("KEDW")` → phases final, flare, rollout, done ; `c.ilsLast` (le test attend un toucher 150–900 m après le seuil et à moins de 8 m de l'axe). A320 : `c.ilsStart(icao, { runway })` (en l'air ; suivre `c.a320App`, `c.ilsRun` reste nul ; son AP s'engage ≥ 5 s après le décollage) |
| Ravitaillement · STOVL | `c.tankerStart({ near: true })` avec `f35AarMode: "auto"`, attendre `aar.stage === "hose"` ; `c.stovlToggle()` sous 128 m/s, léger |
| Lire | `geoNow().alt` (mer), AGL par `sys.heightOverGround`, `airFlight.last.speed` (vitesse air), `geoNow().gs`/`.vs`, `attitudeNow()` (rad), `ourLanded`, `rolling`, `airFlight.failure`, `ilsLast`, `deckLast`, `trapLast`, le journal `kind: "pilot"` (« … m/s down ») |
| TARS | les mêmes actions par `src/ai/game-tools.ts` : `place_ship`, `controls`, `f35`, `jet_mode`, `approach`, `carrier` ; **aucune action propre à l'A320** (FCU, MCDU, repoussage, services) — à faire (PLAN-A320 A18) |

---

## 7. Écarts entre les docs et le code (relevés le 6 novembre 2026)

| Document | Il dit | Le code |
|---|---|---|
| [systemes/04](systemes/04-vol-commandes-camera.md) | vitesse de crash 12 m/s ; roulage sans le modèle de train à ressorts | 4,5 m/s ; jambes ressort-amortisseur (`gear.ts`) |
| [aviation/en/f35.md](aviation/en/f35.md) | train limité à 250 kt | aucune limite appliquée |
| [aviation/](aviation/en/f35.md) | — | aucune page A320 (prévue au plan A18) ; `basics`, `emergencies`, `ils` décrivent le F-35 ou un avion générique |
| [PLAN-A320.md](PLAN-A320.md) | corde moyenne 4,19 m | 7,68 m |

### Trafic Airport : reconstruction retardée (29 novembre 2026)

Le chemin de trafic garde les observations couvrant le temps dessiné, même avec une fin de roulage prédite. Son repli interpole les rapports à ce même instant. Un intervalle observé sol→air accélérant est traité comme départ ; la hauteur de sortie du sol se raccorde progressivement entre VR−10 et VR du profil visuel (valeurs estimées par famille, pas des performances certifiées). L’intention de départ reste conservée jusqu’à 60 s après le premier rapport air admissible ; les lecteurs de file n’acceptent plus climb/takeoff comme arrivée. Un contact d’atterrissage accepté est conservé sur une chronologie continue jusqu’à un départ observé ou une montée >1,5 m/s au-dessus de 8 m ; les sauts temporels réinitialisent cette rétention. Le roulage d’atterrissage ne devient pas takeoff sur une accélération locale du fit. Les courbes de taxi utilisent un rayon 6…30 m adapté à la vitesse observée, toujours limité par les segments du réseau. Les catégories ADS-B de véhicules de surface ne sont plus rendues en avions. Ces changements concernent le trafic observé, pas les commandes de l'avion piloté.
