# Apprendre à piloter un vaisseau — le cours, puis la référence

Ce document apprend à piloter les vaisseaux du jeu — le **Ranger**, le **Lander** et l'**Endurance** — à un humain au
clavier comme à un LLM qui pilote par `__bh`. La **partie I** est un cours progressif : ce qui change dans le vide,
la lecture de la sphère d'attitude et du HUD, puis une leçon par manœuvre (tenir une attitude, monter et descendre
une orbite, circulariser, changer de plan, aller vers la Lune, le rendez-vous et l'amarrage, la rentrée et le plané,
l'atterrissage sous moteur, le décollage, l'Endurance, Gargantua, les pannes), chacune avec son but, ses gestes au
clavier, ses appels `__bh`, ses critères de réussite et ses erreurs. La **partie II** est la référence du code :
physique, commandes, autopilotes, systèmes et limites.

Version illustrée (schémas, captures du cockpit et du HUD) : [apprendre-vaisseaux.html](apprendre-vaisseaux.html).
Pour le joueur, le manuel complet : [VAISSEAUX.fr.md](VAISSEAUX.fr.md) ; la base de connaissances spatiale de TARS :
[spatial/](spatial/fr/orbits.md) ; le HUD : [HUD.md](HUD.md). Pour les avions : [VOL-AVIONS.md](VOL-AVIONS.md). Pour
les tests : [E2E-VOLS.md](E2E-VOLS.md).

*Rédigé le 6 novembre 2026 par lecture du code à `6d11d6b5` (aucun vol lancé pour l'écrire). Les chiffres des leçons
sont ceux de l'école spatiale du jeu (`src/game/spacecourse.ts`), des mesures citées par [VAISSEAUX.fr.md](VAISSEAUX.fr.md)
et des constantes du code ; « calcul » = déduit des constantes, non mesuré. Le code fait foi.*

---

# Partie I — Le cours

## Comment suivre ce cours

Chaque leçon a la même forme : **But**, **À comprendre**, **Au clavier** (codes physiques, noms QWERTY, AZERTY entre
parenthèses), **Par `__bh`**, **Réussi quand**, **Erreurs**. Les leçons suivent celles de l'école spatiale du jeu,
qu'on peut voler ensuite avec TARS (leçon 13).

**Pour un LLM**, la boucle « lire, agir, avancer, vérifier » :

```js
__bh.freeze(true);                                       // vous avancez la simulation vous-même
const c = __bh.camera, p = c.pilot, lire = () => {
  const s = __bh.game.status();
  return { statut: s.status, soi: s.soi, altKm: Math.round(s.altKm),
    peKm: s.orbit && Math.round(s.orbit.peKm), apKm: s.orbit && Math.round(s.orbit.apKm), incDeg: s.orbit && +s.orbit.incDeg.toFixed(1),
    vitesse: Math.round(s.speed), maintien: p.hold, auto: p.auto, manette: +p.throttle.toFixed(2),
    dvDepense: Math.round(c.spent * 299792458), panne: c.airFlight.failure };
};
for (let i = 0; i < 30 * 10; i++) __bh.step(1 / 30);    // 10 s
lire();
```

Deux règles qui évitent la moitié des échecs : **`setHold` et `setAuto` basculent** (pour enclencher à coup sûr :
`p.auto = "none"; p.setAuto("circularize")`), et **on attend l'état final** (`status().status === "orbit"`,
`c.docked`, `c.ourLanded`), pas `p.auto`, car les autopilotes s'enchaînent (circulariser devient « exécuter le
nœud » une image plus tard).

### Les conventions (à connaître avant la première leçon)

| Sujet | Convention |
|---|---|
| **Le temps et `step`** | `__bh.step(dt)` avance la scène de **dt × l'accélération** : à ×100, `step(1/30)` vaut 3,3 s de vol. Une demi-orbite basse (≈ 46 min) demande ≈ 830 pas à ×100. Page gelée, l'image continue d'être dessinée et `requestAnimationFrame` tourne : pour laisser répondre un worker (un plan), `await new Promise((r) => requestAnimationFrame(r))` entre deux paquets de pas. En pause (`animate` faux, après une perte), `step` ne fait plus voler : `__bh.game.pause(false)` |
| **L'accélération du temps** | `__bh.game.warp(x)` (un facteur) sert **hors autopilote**. Sous un autopilote avec `autoWarp` (défaut), l'autopilote **fixe** l'accélération à chaque image : un `warp` est remplacé (`c.setWarpAuthority(false)` rend la main au pilote, sous le plafond de l'autopilote). Touches : **,** plus lent · **.** plus vite · **/** temps réel (; : ! en AZERTY). Dans l'air : ×4 au plus. Lire l'accélération en cours : `__bh.settings.timeSpeed * 4.925490947e-6 * __bh.settings.massSolar` (le facteur, ×1 = temps réel) |
| **Le manche et le RCS par code** | `c.__input ??= c.pilotInput.bind(c); c.pilotInput = (pad) => ({ ...c.__input(pad), pitch, yaw, roll, tx, ty, tz, throttle })`, chaque champ dans [−1, 1] : `pitch` + nez haut, `yaw` + nez à droite, `roll` + à droite, `tx` + droite, `ty` + haut, `tz` + avant (le RCS), `throttle` un débit. Rendre le manche : `c.pilotInput = c.__input`. Le SAS : `p.sas = true/false` ; la récupération (⇧X) : `c.spaceRecoverStart()` (`c.recoverStart()` prend la voie du F-35 dès que l'appareil est dans l'air). Une rotation d'essai : `p.omega = [0.04, 0.06, 0.02]` (rad/s) |
| **Les touches de vol** | lues dans les vues de bord, **cockpit compris** ; ignorées dans la vue « cabine » (on s'y déplace) et la vue extérieure libre — sauf au **poste arrière de la navette** (sa vue cabine), où I K J L H N la translatent dans le sens du regard (leçon 8 quinquies). **K** hors vol prend le vaisseau ; en vol c'est le RCS (haut). **⇧** maintenue seule (ou avec les touches de vol) est « plus de poussée », au bout de 0,1 s : la manette est un niveau, ce que ⇧ ajoute **reste** une fois la touche lâchée ; tenue pour un raccourci (⇧X, ⇧9, ⇧8, ⇧V…) elle ne touche plus la manette (depuis le 13 nov. 2026 : avant, chacun la poussait un peu, et ⇧V ou ⇧K à quai désamarrait) ; sous autopilote, la manette du pilote est ignorée. **⇧9** (translation) : W/S haut/bas, A/D gauche/droite, ⇧/Alt avant/arrière, Q/E roulent toujours |
| **Les hauteurs** | `orbit({ altKm })` : sur la sphère du rayon équatorial ; `status().altKm` : la Terre au-dessus de la mer ; `status().orbit.peKm/apKm` : géodésiques ; une orbite **circulaire** se lit dans `status().orbit.circular` = `{ km, swingKm }` (hauteur moyenne et son écart ; `null` si elle ne l'est pas) |
| **La position** | `__bh.sys.geodetic()` → `{ body, lat, lon, altM, radiusM }` (degrés ; notre côté) ; `__bh.fleet.pose(__bh.fleet.active, __bh.time()).X` (repère home, M) |
| **L'attitude** | `c.attitudeNow()` → `{ pitch, bank, heading }` en radians au-dessus du sol ; `p.omega` = `[x, y, z]` vitesses de rotation (rad/s) autour des axes du vaisseau (x gauche, y haut, z nez) : `Math.hypot(...p.omega)` |
| **Le moteur** | les scènes du jeu (Terre, `game:artemis`, `game:interstellar`) volent au **moteur Crew à 2 g** ; ailleurs le moteur « cinéma » (poussée fixe, sans réservoir) peut donner des accélérations énormes. La poussée suit la manette avec un retard (τ 0,4 s pour le Ranger) : après la coupure il reste ≈ a × τ de Δv (≈ 8 m/s à 2 g) — couper un peu avant, et lire le résultat quand `p.engineNow` < 0,01 |
| **Les sites** | « Kennedy Space Center, Shuttle Landing Facility », « Edwards Air Force Base », « Kourou – Cayenne-Félix-Éboué », « Baikonur, Yubileyniy », « Paris – Le Bourget », « Tanegashima – New Tanegashima Airport », « Woomera » ; Mars : « Jezero crater », « Gale crater », « Utopia Planitia » ; Lune : « Tranquility Base », « Shackleton crater's rim » ; Titan : « Huygens' landing site » ; les mondes de Gargantua. Un morceau du nom suffit **pour `glideTo`** (`glideTo("Kennedy")`) ; `c.entrySite` veut l'**objet** site : `c.entrySite = __bh.sys.runways().find((r) => /Kennedy/.test(r.site.name)).site` |
| **L'alignement** | le nez (repère home) : `c.activePoseNow().ax[2]` ; la vitesse : `n = __bh.sys.nav()`, `n.V − n.refVel` ; aligné = moins de 5° (le test de l'école). Les `flightInfo().dirs.*` sont en coordonnées caméra |

**Après une perte** (rupture, chaleur, crash) : en solo le jeu se met en **pause** et affiche l'écran de perte —
« **Reprendre avant la rentrée** » (l'instantané de la dernière seconde avant l'air épais, au-dessus de 1 km/s ; sinon
« **Reprendre N s plus tôt** » : un point gardé toutes les 10 s de vol stable dans l'air, le plus récent d'au moins 15 s ;
depuis le 13 nov. 2026, seulement le vol et l'appareil perdus — e2e `resume-point`), « **Continuer sans dégâts** » (pour
ce vol seulement, le réglage `damage` gardé — depuis le 13 nov. 2026, audit FX-20), « **Recommencer la scène** ». Une sauvegarde rend aussi les consommables et pannes du vaisseau
(`fleet.systems`) et sa peau ; une mission, un défi ou une leçon en cours ne reprend pas (dit). Par code : un nouveau placement efface la panne (`c.airFlight.failure`) mais ne ferme ni
l'écran ni la pause : cliquer un de ses boutons (`document.querySelector(".craft-lost button").click()` depuis la
console). `__bh.game.pause(false)` sans nouveau placement repart dans l'épave, la panne toujours là.

## Leçon 0 — Monter à bord, choisir son aide

**Au clavier**
- **K** (ou, hors vol, Tab maintenu › **Piloter**) prend le Ranger ; **]** depuis le Ranger : le Lander, puis
  l'Endurance, puis le F-35 ; **[** depuis le Ranger : l'A320.
- **Placer le vaisseau** (la roue, hors vol) : une orbite, un sol, un site. Les scènes de la galerie mettent un
  vaisseau en situation (« Amarrage à l'ISS », « l'Endurance à 800 km »…).
- Réglages › Jeu › Engins spatiaux › **Assistance** : **Assisté** pour commencer (SAS toujours actif, dérive annulée
  près d'un vaisseau), **Réaliste** ensuite, **Manuel** pour l'expert (pas de SAS).
- **⇧X — Récupérer** : la rotation arrêtée ; au-dessus d'un sol, un stationnaire ; en orbite, prograde tenu. Un assemblage lourd (amarré à
  l'Endurance en vrille) ralentit pendant des minutes : la durée est annoncée, et la récupération n'abandonne que si la rotation ne
  ralentit plus depuis 30 s.
  C'est le bouton « je suis perdu ».
- **⇧F4** : l'autopilote **vole**, ou il **assiste** — vous pilotez en suivant son directeur au HUD. Le meilleur moyen
  d'apprendre une manœuvre : la laisser voler une fois, puis la voler assisté.
- **V** : vue suivante (la vue cockpit montre les écrans tactiles du Ranger). **Espace** arrête le temps ; **Échap**
  ouvre le menu de pause. **F6** : TARS.

**Par `__bh`**

```js
__bh.game.preset("game:artemis");                 // une scène du jeu (le trou de ver y est : les placements marchent)
__bh.settings.vessel = "lander";                  // puis attendre __bh.fleet.active === "lander"
__bh.game.orbit("earth", { altKm: 400, inc: 51.6 });
__bh.settings.spaceAssist = "assisted";           // "manual" · "realistic" · "assisted" · "beginner"
```

## Leçon 1 — Dans le vide, rien ne freine

**À comprendre**
- **Pas d'air, pas de frottement.** Une rotation lancée continue ; une vitesse acquise reste. Le moteur ne fait pas
  « avancer » : il **change la vitesse** (le Δv, en m/s), dans la direction du nez.
- **Le SAS** (T) amortit les rotations et tient l'attitude quand le manche est lâché. Sans lui, le manche donne une
  accélération de rotation que seul un contre-manche arrête.
- **Le RCS** : des petits propulseurs qui **translatent** le vaisseau sans le tourner (I/K, J/L, H/N), à 8 % de la
  poussée principale ; **⇧9** fait des touches d'attitude des touches de translation (utile pour l'amarrage). Les petites
  corrections (celles du pilote d'amarrage, 0,1 à 2 % de la poussée) se voient et s'entendent en brèves bouffées des tuyères,
  d'autant plus fréquentes que la correction est forte (`jets.ts`, depuis le 5 déc. 2026 ; avant, rien sous 3 %).
- **Le nez n'est pas la trajectoire** : on peut voler en marche arrière, de travers. Ce qui compte est la vitesse par
  rapport au corps de référence (la sphère d'influence où l'on est).
- **Les ordres de grandeur** (calcul, réglages du jeu) : le Ranger accélère à 2 g au plus pleins réservoirs, le Lander
  à 1,5 g, l'Endurance à 0,24 g. Le Δv embarqué est énorme (~0,29 c) : **les ergols ne limitent pas un vol dans le
  Système solaire** ; ce qui limite, c'est la structure (9 g, 6 g, 1,5 g), la chaleur et le temps.

**Au clavier** (leçon « L'attitude et le RCS » de l'école ; en **Réaliste** ou **Manuel** — en Assisté le SAS ne se
coupe pas) : T pour couper le SAS, une impulsion de roulis — la
rotation continue ; **⇧X** l'arrête. Tourner le nez de 90° (W/S, A/D, Q/E), puis **arrêter la rotation sous 0,5°/s**.
Puis **⇧9** (le RCS en translation : W/S deviennent haut et bas) et une poussée de 2 s vers le haut.

**Réussi quand** : la vitesse de rotation sous 0,5°/s (`p.omega`, rad/s) ; `p.fired` montre ce qui a poussé.

## Leçon 2 — Lire la sphère d'attitude et le HUD Espace

![La sphère d'attitude (navball) du Ranger](img/comment-jouer/c_navball.webp)

**La sphère d'attitude** (navball) montre le ciel autour du vaisseau : la moitié **bleue** est au-dessus de
l'horizon du corps de référence, la **brune** en dessous ; le **repère fixe** au centre est le nez. Les marqueurs :

| Marqueur | Couleur | Ce que c'est | Touche du maintien |
|---|---|---|---|
| **Prograde** | jaune | la direction de la vitesse (par rapport au corps de la sphère d'influence, ou à la cible en mode cible) | **1** |
| Rétrograde | jaune, barré | à l'opposé | **2** |
| **Radial extérieur / intérieur** | cyan | s'éloigner du corps / aller vers lui (près de Gargantua : le trou) | **3 / 4** |
| **Normal / anti-normal** | magenta (triangle) | perpendiculaire au plan de l'orbite | **5 / 6** |
| **Cible / dos à la cible** | orange | vers la cible choisie (Tab bref : cible suivante) | **7** / panneau |
| **Nœud** | — | la direction de la prochaine poussée planifiée | panneau (NODE) |

Un maintien pointe le nez sur son marqueur et l'y garde ; il est aligné à moins de 5°. **⌫ (Retour arrière)** lâche
tout (mission, maintien, autopilote, récupération). **Changer de vaisseau** (la flotte, Tab) laisse aussi tout : le vaisseau
pris ne vole rien de celui quitté (depuis le 8 déc. 2026 ; avant, son vol stationnaire, son amarrage ou son maintien
continuaient sur le nouveau). Une protection peut ensuite prendre son propre autopilote — trop près d'un engin, le maintien en
station ; le sol devant les moteurs, le vol stationnaire.

**En suivant un autre joueur** (une salle, 29 déc. 2026) : votre vaisseau continue sans vous, sur son orbite ou avec son pilote automatique ; près du
sol, il tient sa place. Une navette qui plane à la main doit d'abord être confiée à son atterrissage automatique. **⇧K** le reprend, **⌫** le reprend
et coupe tout.

![Le HUD Espace : l'orbite, la cible, la prochaine poussée](progress/162_hud_space.jpg)

**Le HUD Espace** (en cyan à droite du centre) : l'orbite autour du corps de la sphère d'influence — **apoapside (Ap)
et périapside (Pe)** avec leurs hauteurs et le temps pour y aller, l'inclinaison, l'excentricité, la période —, le
prochain événement (un impact en rouge), la distance et la vitesse de rapprochement de la cible ; la **prochaine
poussée** (compte à rebours, Δv, durée à pleine poussée, et un anneau autour du marqueur de nœud : vert à 2°, ambre à
10°). **⇧²** passe d'un HUD à l'autre (automatique, Atmosphère, Espace, Approche).

**Par `__bh`** : `__bh.game.status()` → `status` (`landed`, `flight`, `suborbital`, `orbit`, `escape`, `hyperbolic`…),
`soi`, `altKm` (la Terre : au-dessus de la mer), `speed` (par rapport au centre du corps), `orbit`
(`peKm`, `apKm`, `incDeg`, `ecc`, `period` [s], `tPe`, `tAp`), `target` (`distKm`, `rate`, approche minimale `caKm`
dans `caIn` s) ; `c.flightInfo()` (`hold`, `auto`, `dirs` : les directions des marqueurs) ; `__bh.game.pilotState()`
(une ligne : SAS, maintien, autopilote, manette).

## Leçon 3 — Monter et descendre une orbite

**À comprendre** — la règle d'or de la mécanique orbitale : **une poussée change l'orbite de l'autre côté**.
- Pousser **prograde** (plus vite) **élève le point opposé** de l'orbite : à la périapside, l'apoapside monte.
- Pousser **rétrograde** (plus lent) **abaisse le point opposé**.
- Pousser **radial** fait tourner l'orbite ; **normal**, changer son plan (leçon 5).
- Monter coûte de la vitesse : une orbite plus haute est plus lente.

**Au clavier** (leçon « Monter et descendre ») : en orbite basse, **1** (prograde), **Maj** maintenu (manette),
regarder **Ap** monter au HUD, **X** (couper) quand **Ap = 600 km** ; puis **2** (rétrograde), pousser jusqu'à
**Ap < 450 km**.

**Par `__bh`**

```js
__bh.game.orbit("earth", { altKm: 400 });                         // hauteurs sur la sphère du rayon équatorial
p.hold = "none"; p.setHold("prograde");
for (let i = 0; i < 30 * 20; i++) __bh.step(1 / 30);              // le nez sur le prograde
p.throttle = 1;
for (let i = 0; i < 30 * 600 && __bh.game.status().orbit.apKm < 600 - 28; i++) __bh.step(1 / 30);  // couper ~28 km avant
p.throttle = 0;
for (let i = 0; i < 30 * 5 && p.engineNow > 0.01; i++) __bh.step(1 / 30);       // la poussée retombe
__bh.game.status().orbit;                                          // apKm ≈ 600
```

**Réussi quand** : `orbit.apKm` à ±10 km de la consigne, lu une fois la poussée retombée (`p.engineNow < 0.01`).
**Erreurs** : pousser hors de l'axe (l'orbite tourne ou penche) ; oublier de couper (l'apoapside s'envole) ; couper
pile à la consigne (la poussée qui retombe ajoute encore ~8 m/s, ≈ 25–30 km d'apoapside en orbite basse).

## Leçon 4 — Circulariser et le transfert de Hohmann

**À comprendre** — le **transfert de Hohmann** est le moyen le plus économique de passer d'une orbite circulaire à
une autre : **une poussée prograde** pour élever l'apoapside à la hauteur voulue, **une demi-orbite** de croisière,
**une poussée prograde à l'apoapside** pour relever la périapside — l'orbite redevient circulaire.

**Au clavier** : **9** (circulariser) ou le bouton **CIRC** : l'autopilote planifie la poussée à la prochaine apside,
y vole (le temps accéléré jusqu'à elle) et ajuste l'orbite ; il a fini sous 0,2 m/s d'écart (« Circular: A × B km —
X m/s spent »). Le plan de la leçon de l'école : le transfert vers **800 km** volé par TARS, la circularisation à
l'apoapside par vous.

**Lire le résultat** : par `status().orbit.circular` (`km`, la hauteur moyenne ; `swingKm`, son écart) — mesuré en jeu
après CIRC à 51,6° d'inclinaison : `circular` = 587 km ± 1 km, alors que Pe et Ap (géodésiques) lisaient 588 et 608 km :
la Terre est aplatie, une orbite circulaire passe 21 km plus « haut » au-dessus des pôles qu'à l'équateur. Ne pas juger
une orbite circulaire par Ap − Pe.

**Par `__bh`** : `p.auto = "none"; p.setAuto("circularize")`, puis avancer (l'autopilote règle lui-même
l'accélération du temps jusqu'à la poussée ; un `game.warp` serait remplacé) jusqu'à ce que
`__bh.game.status().orbit.circular` ne soit plus `null` et que `p.auto === "none"`. `orbit.circular` donne la
hauteur moyenne et son écart.

**Erreurs** : attendre `p.auto === "circularize"` (il est devenu `"node"`) ; juger l'orbite trop tôt (la
correction finale vient après la poussée principale).

## Leçon 5 — Changer de plan

**À comprendre** : le plan d'une orbite ne se change qu'**à un nœud**, là où l'orbite croise le plan voulu, par une
poussée **normale** ou **anti-normale** (5 / 6). **Le signe** : au **nœud ascendant** (on passe l'équateur vers le
nord), une poussée **normale augmente** l'inclinaison, anti-normale la diminue ; au nœud descendant, c'est l'inverse.
L'inclinaison (`status().orbit.incDeg`) se mesure par rapport à l'**équateur de date** du corps (le Soleil : l'écliptique). C'est cher : Δv = 2 v sin(Δi / 2) — changer de 45° une orbite basse coûte
environ 0,77 fois sa vitesse orbitale (≈ 5,9 km/s à 400 km), plus qu'un aller vers la Lune.

**Au clavier** : **O** ouvre l'ordinateur de vol (sur la carte) › onglet **ORBIT** › Inclinaison : 45° ; **PLAN** puis
**EXÉCUTER** — il choisit le nœud **le plus éloigné du corps** (le moins cher), attend, se tourne, pousse. Ou à la
main : **5** (ou 6), et pousser au passage du nœud — le nœud ascendant est l'instant où `__bh.sys.geodetic().lat`
passe 0 vers le nord. Une orbite exactement équatoriale n'a pas de nœud défini.

**Par `__bh`** : `c.fcSetPlan(burns, note)` puis `c.fcExecute()` — `burns` : `{ t, dv: [prograde, normal, radial],
label }`, où `t` [s d'ici] est le **milieu** de la poussée et `dv` [m/s] est pris dans le repère orbital au nœud (il le
suit pendant la poussée) ; ou l'outil de TARS qui planifie et exécute :
`await __bh.tars.tools().find((x) => x.name === "plan_maneuver").run({ op: "inclination", incDeg: 61.6 }, new AbortController().signal)` ;
ou `orbit(…, { inc })` pour placer directement.

## Leçon 6 — Aller ailleurs : la Lune, les planètes

**À comprendre** : le vaisseau quitte la **sphère d'influence** (SOI) de la Terre pour celle de la Lune. Le plan :
une poussée de départ à l'instant où la Lune sera au rendez-vous, une croisière (accélérée), parfois des corrections,
une poussée de capture à l'arrivée. Mesuré (VAISSEAUX.fr.md) : depuis l'orbite basse, départ **3 089 m/s**
(2 min 38 s), capture **804 m/s** (41 s), **3 893 m/s** prévus.

**Au clavier** : **O** — l'onglet **MISSION** de l'ordinateur de vol : une destination (la Lune), l'arrivée (orbite,
survol, retour libre), la hauteur ; **PLAN**, puis **EXÉCUTER** (le même bouton est aussi sur le plan de mission).
Le départ attend que la Lune traverse le plan de l'orbite **tel qu'il aura tourné** d'ici là (le nœud d'une orbite basse tourne de quelques
degrés par jour) : de quelques heures à une douzaine de jours. Une visée qui n'arrive pas près de l'astre est refusée, avec la
distance où elle passerait ; les deux traversées suivantes sont essayées avant.
**⇧O** : le plan de mission (chaque poussée, son échéance, son Δv, le budget et la marge). Le temps s'accélère avec **,** **.** **/** (; : ! en AZERTY) ; sous un
autopilote, c'est lui qui fixe l'accélération (`autoWarp`).

**Par `__bh`**

```js
await __bh.camera.missionPlan({ target: "moon", arrival: "orbit", altKm: 100 });  // le plan vient d'un worker
__bh.camera.missionCommit(); __bh.camera.fcExecute();
// avancer par paquets de pas, avec une image entre deux (le worker répond entre les images) ;
// réussi quand __bh.game.status().soi === "moon" && status === "orbit"
```

**Erreurs** : avancer tout le vol dans un seul appel synchrone (le worker ne répond pas dedans) ; changer la date
(`game.setDate`) après avoir planifié — le plan est abandonné.

## Leçon 6 bis — Les points de Lagrange, l'orbite Halo et JWST

**À comprendre** — autour de deux corps qui tournent l'un autour de l'autre (le Soleil et la Terre avec sa Lune, la
Terre et la Lune, Jupiter et ses lunes…), cinq points accompagnent le second sans moteur : **L1** entre les deux, **L2**
au-delà du second, **L3** de l'autre côté du premier, **L4** et **L5** à 60° devant et derrière lui sur son orbite. Le jeu
les calcule pour chaque couple (`src/system/lagrange.ts`) ; un couple Soleil–planète prend la planète **avec ses lunes**
(leur barycentre : Soleil–(Terre+Lune)). **L1, L2, L3 sont instables** (des cols : un écart double en quelques semaines —
à L2 Soleil–Terre, ×e en ≈ 23 jours ; à L2 Terre–Lune, en ≈ 2 jours) : on n'y reste qu'en corrigeant. **L4 et L5 sont
stables** tant que le second est moins de 1/26 du couple (critère de Routh) — pas Pluton–Charon. Autour de L1/L2 on ne
se pose pas au point : on décrit une **orbite Halo**, une boucle en trois dimensions qui en fait le tour (celle de JWST à
L2 Soleil–Terre : amplitude verticale A_z 260 000 km, ≈ 180 jours par tour) ; autour de L4/L5, une petite **boucle de
libration** (l'épicycle des Troyens, à la période du couple, et une oscillation verticale indépendante). Ces orbites
suivent l'angle du couple : la même à toute date, et le jeu, la carte, l'équipage et le réseau voient la même.

**Au clavier**
- **Tab** : les cibles comprennent L1–L5 Soleil–Terre et Terre–Lune (et JWST quand il est affiché) ; la carte (**M**)
  les montre (Soleil–Terre, Terre–Lune, Mars, Jupiter, Saturne ; L1–L3 en ambre, L4–L5 stables en vert, instables en rouge) avec la boucle Halo, et
  un clic les cible.
- **O** — l'onglet **MISSION** : le groupe « Points de Lagrange & JWST » (JWST, L1–L5 Soleil–Terre et Terre–Lune, ceux du
  corps où l'on est, L2 de Mars, L4/L5 de Jupiter). L'arrivée : **HALO (JWST)** (une orbite Halo — ou la boucle autour de
  L4/L5 — d'amplitude **Halo A_z**, le défaut du point proposé), **LIBRATION** (au point même, puis maintien à poste),
  **SURVOL** (on y passe, sans poussée d'insertion). Le champ A_z n'accepte que les amplitudes que le modèle sait voler
  (Soleil–Terre L2 : 15 000 à 980 000 km ; Terre–Lune L2 : ≈ 650 à 42 000 km) : une valeur hors de cette plage est
  ramenée au bord, **avec un message sous le champ** ; la note du plan dit l'amplitude retenue (« A_z 260,000 km ») et,
  si elle a été ramenée, celle demandée.
- **PLAN** puis **EXÉCUTER** : trois poussées — le départ, une correction à mi-route (à 40 % du trajet, revisée en vol ;
  vers une sonde, une seconde un jour avant l'arrivée), l'insertion à l'arrivée. **Le plan attend le bon jour** : celui où le
  point traverse le plan de votre orbite (le nœud d'une orbite basse tourne de quelques degrés par jour), pour ne payer
  aucun changement de plan. La note dit l'attente (« poussée de 3,16 km/s dans 26,1 j ») : de quelques heures à un mois, deux
  sur une orbite très inclinée. La poussée est toujours dans le sens de la marche. Durées : Terre → L1/L2 Soleil–Terre ou
  JWST, 21 à 35 jours ; Terre → L1–L5 Terre–Lune, 3 à 4,2 jours ; L4 et L5 Soleil–Terre, 10 à 13 mois. Coûts depuis une orbite
  basse, avec tous les moteurs : **3,06 à 3,20 km/s** de départ ; insertion 0,3 à 0,65 km/s à L1/L2 Soleil–Terre et au JWST,
  0,6 à 0,9 à L1 Terre–Lune, 1,1 à L2 Terre–Lune (`tests/lagrange-plan.test.ts` ; volé sans affichage par le vrai
  contrôleur, l'Endurance jusqu'au JWST : 3 187 + 484 m/s, `tests/endurance-jwst.test.ts` ; revu en jeu par l'e2e `endurance-moon`).
  Un plan trop cher, qui n'arrive pas ou qu'un moteur trop faible ne peut voler est refusé avec sa raison. Le Lander n'a que
  12 jours de batterie en croisière (le Ranger, 12 jours d'oxygène) : le plan le dit avant l'exécution, puis une alerte tout le long
  (« BATTERIE POUR 12 J · ARRIVÉE DANS 61 J »).
- À l'insertion, l'**autopilote Halo** prend la suite (HALO : `orbit` avec l'amplitude et la phase du plan) ou le
  **maintien à poste** (LIBRATION, JWST : `keep`).
- **⇧0 — l'autopilote Halo à la main** : la cible étant un point de Lagrange, à moins de max(3,5 × A_z, 40 000 km) du point
  il se cale sur la phase de l'orbite la plus proche de l'appareil (« Halo orbit · … ») et la tient : la vitesse de
  l'orbite, plus une correction vers elle, la gravité compensée par l'accélération propre de l'orbite ; l'accélération du
  temps plafonnée à un tour en 90 s. Plus loin, il vole vers le point d'entrée de l'orbite (freinage calculé sur 60 % de
  la poussée) puis s'y cale. Le hub montre l'écart à l'orbite et la dérive.
- **⇧8 — maintien à poste au point** : la cible étant un point de Lagrange, à moins de max(3 rayons de Hill, 50 000 km)
  (≈ 4,4 millions de km à L2 Soleil–Terre, ≈ 190 000 km à L2 Terre–Lune), il tient le point exact (approche à
  min(250 m/s, √(0,1·d), 0,02·d)), accélération ≤ ×5 000 ; plus loin : « Station keeping: get closer to … first ».
- **JWST** : **Tab** jusqu'à JWST, ou la caméra (« Aller à » JWST, 38 m de son miroir). **⇧8** à moins de 10 km : tenu à
  la position relative où il est enclenché, dans le repère du télescope (bouclier vers le Soleil, miroir de l'autre côté,
  axe de visée +Z), accélération ≤ ×10. Une mission FC vers JWST arrive à 200 m de son côté miroir puis maintient à poste.

**Par `__bh`**

```js
__bh.game.setDate("2026-11-24T12:00:00Z");
__bh.game.orbit("earth", { altKm: 400, inc: 28.5 });
__bh.camera.selectTarget("lag:earth:2");
const r = await __bh.camera.missionPlan({ target: "lag:earth:2", arrival: "halo", altKm: 260000 });  // r.note : Δv, A_z
__bh.camera.missionCommit(); __bh.camera.fcExecute();
// directement sur l'orbite, puis l'autopilote Halo :
const t = __bh.time(), P = { azM: __bh.lagrange.defaultAzM("lag:earth:2"), branch: -1, phase0: 0 };
const h = __bh.lagrange.halo("lag:earth:2", t, P);          // pos, vel, acc, synM, periodDays, azM
__bh.game.placeAt({ frame: "ours", X: h.pos, vel: h.vel, fwd: [0, 1, 0], up: [0, 0, 1], note: "SE-L2 Halo" });
const p = __bh.camera.pilot; p.auto = "none"; p.setAuto("orbit");   // __bh.camera.ourHalo : cible, azM, phase0
__bh.lagrange.azRange("lag:earth:2");                        // { minM, maxM } : les amplitudes possibles
```

**Erreurs** : chercher à « se poser » sur L1/L2 sans maintien (le point s'éloigne en quelques jours) ; enclencher ⇧0 à des
millions de km (il y va à la loi d'approche : planifier avec l'ordinateur de vol) ; ⇧8 trop loin du point ou de JWST
(refusé) ; demander une amplitude hors de la plage (ramenée au bord — lire le message et la note).

## Leçon 7 — Le rendez-vous et l'amarrage

**À comprendre** — la mécanique orbitale de proximité est contre-intuitive : **pousser vers la cible fait monter,
et monter fait ralentir — on passe derrière**. Pour rattraper une cible devant soi sur la même orbite, on descend un
peu (orbite plus courte, plus rapide). D'où le rendez-vous planifié : un transfert, puis l'approche finale.

**Au clavier**
- **Se placer** : la leçon de l'école « Le rendez-vous » met l'ISS 20 km devant (`__bh.flight.school.space("rendezvous",
  "try")`) ; la scène « Earth: docking to the ISS » place le Ranger à 60 m de son port
  (`__bh.presets["Earth: docking to the ISS"].issDistance = 20000` avant le préréglage pour 20 km ; ou
  `__bh.iss.start(__bh.time(), 20000)` puis `__bh.game.placeAt({ frame: "ours", …, note })`).
- **Au-delà de 3 km**, `setAuto("dock")` refuse : `__bh.game.target("iss"); c.rendezvousStart()` planifie tout le
  rendez-vous (puis `node` → `dock`). Le port visé : le plus proche à l'enclenchement (IDA-2 pour le rendez-vous).
- **Avant le contact**, `c.dockInfo` donne `range`, `along`, `lateral`, `closing`, `angle`, `spin` (de port à port) ;
  `status().target.distKm` est de centre à centre et `rate` est positif quand on s'éloigne.
- **Le couloir** : sur l'axe à 15 % près (0,5 m près du port), ports à moins de 15°, moins de 0,5 m/s ; hors du couloir,
  au double de la limite de rapprochement, la protection enclenche le maintien à poste (autour de tout vaisseau aussi).
- **Les ports** : celui du Ranger est son **sas arrière** (axe −z : on s'amarre en marche arrière), celui du Lander son
  sas dorsal, l'Endurance a ses deux moyeux ; l'ISS, IDA-2 (Harmony avant) et IDA-3 (zénith).
- **Tab** (bref) : choisir la cible (l'ISS, un vaisseau). **B** : à moins de **3 km**, l'autopilote d'amarrage ;
  au-delà, **tout le rendez-vous** planifié et volé, puis l'amarrage.
- L'approche s'arrête aux points d'attente : **WP1 à 220 m** (30 s, « feu vert pour l'approche »), **WP2 à 20 m**
  (20 s, « feu vert pour la capture »), puis l'attente alignée à **10 m**, puis la capture.
- **À la main** (leçon « L'amarrage à la main ») : le **COAS** — une croix sur l'axe de notre port, le port visé un
  cercle, vert sous 1° — ; **⇧9** (RCS en translation) ; aligner, annuler la dérive, s'approcher à **0,1 m/s**.
- **Le viseur optique de la navette** (roue › Amarrage › Viseur optique, un clic sur l'instrument, TARS, `__bh.game.sight("aft")`) : l'œil
  passe derrière, sous la fenêtre du plafond, dans l'axe d'amarrage. Un réticule de **10°**, une marque par degré, focalisé à l'infini :
  il reste sur l'axe quand la tête bouge. Distance = taille ÷ (angle × 0,01745) : les 109 m de la station couvrent 10° à 620 m. Un seul
  instrument pour deux places : l'interrupteur du panneau O19 l'amène à l'arrière, celui du panneau O1 à la vitre avant, dans l'axe du
  nez. Sur l'instrument : deux boutons pour la lumière, la glace pour le filtre de jour (`src/shuttle/sight.ts`).
- **⇧8 — maintien à poste** : tenu immobile par rapport à la cible (à moins de 5 km). Amarré, il désamarre et recule de 30 m droit dans l'axe du port : 10 cm/s au départ, puis plus vite ; la navette tourne avec la station pendant ce temps.

![L'amarrage automatique à l'ISS : les 200 derniers mètres](progress/134_autodock.jpg)

**Capture** si, au contact : écart latéral **< 0,3 m**, angle entre les ports **< 10°**, vitesse relative
**< 0,5 m/s**, rotation relative **< 3°/s**. Sinon le vaisseau **rebondit** et le message nomme le terme fautif
(« Bounced off …'s port · 0.62 m/s — 0.5 at most »). Sphère d'exclusion autour de l'ISS : 200 m, à n'y entrer que
par le couloir d'amarrage.

**Par `__bh`**

```js
__bh.setDate(Date.UTC(2026, 9, 1, 12)); __bh.game.preset("Earth: docking to the ISS");
const c = __bh.camera; __bh.freeze(true);
c.pilot.auto = "none"; c.pilot.setAuto("dock");
for (let i = 0; i < 30 * 600 && !c.docked; i++) __bh.step(1 / 30);
c.docked;                                   // true ; c.undock() pour repartir (5 cm/s)
```

**Erreurs** : manette ou RCS touchés amarré — cela **désamarre** ; s'approcher trop vite dans les 20 derniers mètres
(le HUD passe au rouge) ; viser la station plutôt que l'axe du port.

## Leçon 8 — Rentrer dans l'atmosphère et se poser en planant (Ranger)

**À comprendre**
- Pour revenir, on **abaisse la périapside dans l'air** par une poussée rétrograde (sous **60 km** pour la Terre),
  puis l'air freine. **Bouclier d'abord, nez haut** (40° d'incidence pour le Ranger) : le plasma devant.
- Le **couloir de rentrée** : trop raide, la charge et la chaleur dépassent les limites (bouclier 1 950 K, 9 g) ;
  trop plat, le vaisseau rebondit. Le guidage règle l'**inclinaison** pour viser le site (toutes les 2 s simulées) et
  garde la charge sous 2,4 g ; il s'incline **d'abord du côté du site**, puis l'inverse quelques fois pour rester dans l'axe.
- Passé loin de l'axe de la piste (plus de 20 km), le planeur **compte son énergie** (hauteur + vitesse) contre le chemin
  qui reste : il garde l'aérofrein rentré tant qu'il n'a pas d'énergie de trop et va droit au début de la finale.
- Sous Mach 2,5, le Ranger est un **planeur** (finesse ~6) qui se pose comme la navette : une **pente raide de 12,6°**
  (jusqu'à 19° s'il arrive haut) à **160 m/s**, vers un point de visée **≈ 3 km avant le seuil** ; une ressource vers
  **90 m** sur une pente de **1,5°** à 130 m/s ; l'arrondi à **12 m** ; le toucher **450 m après le seuil** ; hauteur
  de décision 60 m (deux remises de gaz automatiques au plus). Dans l'air, le temps ne s'accélère pas au-delà de ×4.

**Au clavier**
- **⇧G** — Rentrée et atterrissage : la désorbitation vers le site choisi (onglet **ATTERRIR** de l'ordinateur de
  vol), l'attente, la poussée, la rentrée guidée, le plané et l'atterrissage, en une touche. **Z** (plein gaz) remet
  les gaz en approche.
- À la main (leçon « Le plané et la piste ») : **⌫** relâche l'autopilote de rentrée (ou **⇧F4** pour le voler
  assisté, en suivant son directeur) ; le Ranger vole **déjà en mode avion** (lâché, il tient sa pente ; **F** passerait
  au mode « ordinateur de vol ») ; le vecteur vitesse sur le point de visée (le losange du HUD Approche), **G** — le train sorti
  **avant 500 m** (oublié, l'alarme sonne à 152 m, une demi-minute avant le sol) —, arrondi à **14 m**, toucher **sous 3 m/s** ; manette à 0 sur les roues = freins.

![La rentrée volée : couloir, charge, chaleur](progress/145_entry_flown.jpg)

**Par `__bh`** : `__bh.game.glideTo("Edwards")` (80 km avant, 25 km de haut, 750 m/s, l'autopilote de rentrée
engagé : le départ le plus fiable) ; depuis l'orbite, `orbit(…)`, puis `p.auto = "none"; p.setAuto("entry")` (le site
le plus proche du plan de l'orbite, ou `c.entrySite` s'il est posé), et attendre que `c.entryRun.phase` passe de
`"plan"` à `"wait"` (le plan vient d'un worker, entre deux images). Le journal donne le
toucher : « Touchdown … · X m/s down ».

**Réussi quand** (le dernier toucher : `c.lastTouch` → `sink`, `gear`) : `c.ourLanded`, `c.airFlight.failure === null`, taux de chute < 3 m/s, arrêt dans l'axe
(`c.runwayView().across` < 10 m).

**Erreurs** : partir trop près ou trop bas (sous énergie : remise de gaz) — le plané **ne remet pas de poussée**, seule
la remise de gaz vole aux moteurs ; le train oublié ; l'Endurance (pas de bouclier : elle brûle).

### La navette, en un choix

*(Volé par `tests/shuttle-auto.test.ts` et `tests/e2e/shuttle-auto.e2e.test.ts`.)*

**Tab › Tout automatique** : elle fait tout le vol, étape par étape. Un bandeau en bas à gauche dit laquelle.

| Choix | D'où | Ce qu'elle fait |
|---|---|---|
| **Jusqu'en orbite** | au sol | le pas 39A, le compte depuis T−2 min 35, la montée, l'orbite arrondie |
| **Jusqu'à l'ISS** | au sol ou en orbite | l'attente de la fenêtre, le compte repris à T−2 min 35 et le décollage s'il le faut, le rendez-vous, l'amarrage |
| **Hubble en soute** | Hubble à moins de 250 m | l'approche, la saisie, le berceau |
| **Relâcher Hubble** | Hubble tenu ou en soute | il est levé, lâché ; la navette recule de 40 m et range son bras |
| **Rentrer et se poser** | en orbite, ou en plané | Hubble relâché ou désamarrage s'il le faut, le bras rangé, la rentrée, la piste, l'arrêt |

- **Arrêter** (le bandeau) : plus d'étape suivante ; celle en cours se termine. **⌫** : tout s'arrête, vous avez les commandes.
- Prendre le bras en main, ou reprendre la montée ou le plané, l'arrête aussi.
- Elle se pose sur la première piste possible, parfois Baïkonour. Pour en choisir une : l'ordinateur de vol, onglet **ATTERRIR**, avant de partir.

## Leçon 8 ter — La navette en orbite : tourner, pousser, choisir ses moteurs

*(Volée par `tests/shuttle-prop-flight.test.ts` ; les panneaux à la souris et les panaches par `shuttle.e2e`, partie « propulsion ».)*

**À comprendre**
- **Deux moteurs orbitaux (OMS)**, à l'arrière en haut : 5,4 t de poussée, soit 0,54 m/s² pour la navette pleine. Ils sont **allumés ou coupés**, sans
  réglage. Les réservoirs donnent environ **370 m/s** ; une désorbitation en prend 90 à 190.
- Leur poussée passe par le centre de gravité, **15° sous le nez** : pendant une poussée, le nez n'est donc pas dans la direction où l'on pousse. C'est
  normal, et les tenues le font pour vous.
- **44 propulseurs (RCS)** : 38 de 395 kg et 6 verniers de 11 kg, au nez et dans les deux nacelles. Tourner la pousse un peu de côté, comme la vraie.
- Lâchez le manche : elle s'arrête. Mais elle reste orientée **sur les étoiles**, et l'horizon tourne sous elle de 4° par minute.

**Au clavier** : comme les autres vaisseaux. **1 à 7** : les tenues. **Z** allume les moteurs, **X** les coupe. ⇧9 : translation.

**Roue du vaisseau › Navette › Propulsion** : les moteurs qui poussent (les deux, un seul, les quatre propulseurs arrière), la rotation lente, les verniers, la
tenue sur l'horizon.

**Dans le poste**
- **Pylône central, ORBITAL DAP** : **A** tourne à 2°/s, **B** à 0,5°/s. **INRTL** tient les étoiles, **LVLH** l'horizon, **FREE** laisse dériver, **AUTO** suit
  la tenue. **PULSE** : une petite impulsion à chaque appui. Le même clavier est à l'arrière. **VERN** : 0,2°/s, presque sans ergols.
- **OMS ENG**, au même endroit : **OFF** désarme un moteur. Un moteur désarmé ne s'allume pas.
- **Au plafond** : les vannes — celles des propulseurs au panneau **O7**, celles des moteurs orbitaux au panneau **O8**, à droite. Une vanne d'hélium fermée, le réservoir ne pousse plus que sur sa pression restante. Les vannes **CROSSFEED** font
  boire une nacelle dans l'autre, ou les propulseurs dans les réservoirs des moteurs.
- **Clavier** : `SPEC 23 PRO` montre les réservoirs, les vannes et les propulseurs qui tirent ; `RESUME` revient. Pendant l'attente de la désorbitation,
  `ITEM 2 EXEC` choisit le moteur gauche (1 : les deux, 3 : le droit, 4 : les propulseurs arrière).

**Alléger le nez avant la rentrée** : roue › Navette › Propulsion › **Vider les propulseurs avant** (ou, sur la page DEORB MNVR, ITEM 35, 36, puis 37 pour arrêter).
Les quatre propulseurs de lacet du nez brûlent des deux côtés à la fois : la navette ne bouge pas. Trois minutes pour une tonne ; le centre de gravité recule
d'une vingtaine de centimètres. Les vrais équipages ne le font que si le centrage le demande. Impossible amarrée ou dans l'air.

**Attention à la rentrée** : de Mach 25 à Mach 1, **seuls les propulseurs arrière tiennent le lacet**. Vides, la navette part en dérapage et se brise. Il en
reste d'habitude 20 à 30 % à l'arrêt ; ne les gaspillez pas en orbite. **NO Y JET** (panneau de gauche) les coupe : à ne pas toucher au-dessus de Mach 3,5.

![Les deux moteurs orbitaux et les propulseurs](progress/navette/n4-moteurs.jpg)

## Leçon 8 bis — Poser la navette spatiale

*(Volée en automatique, de l'orbite à la piste, par `shuttle.e2e` et `tests/shuttle-return.test.ts` ; à la main en suivant l'anneau, par ce
dernier. La page illustrée viendra à l'étape N14 du [plan](PLAN-NAVETTE-HELICOPTERES.md).)*

**À comprendre : la rentrée**
- L'autopilote allume les moteurs pour freiner d'environ 100 m/s (90 depuis 250 km, 190 depuis 700), une heure avant la piste. La navette peut
  rejoindre une piste jusqu'à **1 300 km de côté** : il attend le premier passage qui le permet.
- Elle entre à **40° d'incidence**, et les garde jusqu'à Mach 14 ; ensuite le nez descend peu à peu, jusqu'à 14° à Mach 2,5.
- **Elle règle sa distance en s'inclinant, pas en levant le nez** : inclinée à 50–75°, elle freine plus et va moins loin. Quand le cap s'écarte
  trop de la piste (17° à grande vitesse, 10° sous Mach 4), elle bascule de l'autre côté : ce sont les **virages en S**, 2 à 4 par rentrée.
- Chiffres d'une rentrée normale : 1,6 g, 51 à 61 W/cm² au nez, bouclier à 1 760–1 840 K (limite 2 090). L'aérofrein s'ouvre seul à Mach 10.
- À Mach 2,5, 23 à 24 km de haut et 93 km de chemin restant, le guidage terminal prend la suite.

**À comprendre : le plané**
- La navette plane **mal** : finesse ≈ 1 en rentrée, ≈ 2 à Mach 2,5, ≈ 5 en subsonique, 3 aérofreins sortis. Une seule approche, sans moteur.
- Sous Mach 2,5, le guidage va au **cône d'alignement** : un cercle de 5 à 9 km de rayon, tangent à l'axe entre 9 et 13 km avant le seuil. Il
  choisit le côté et la longueur qui conviennent à l'énergie, et l'**aérofrein** (la gouverne fendue) mange ce qui reste. S'il reste trop
  d'énergie pour l'aérofrein, il s'écarte d'abord : un virage en S, puis il revient au cône.
- La finale est **très raide : 20°** à 295 kt, vers un point 2,2 km avant la piste. Ressource vers 600 m sur 1,5°, arrondi, toucher vers **200 kt**.
  La carte du pilote automatique écrit le point **visé**, 760 m après le seuil ; dans les essais, la navette touche entre 380 et 600 m, un peu avant.
- **Les feux de la piste vous guident**, de jour comme de nuit. Dans la pente raide : deux rangées de quatre feux avant la piste, **deux blancs et deux
  rouges** entre 18 et 20° ; plus de rouge, trop bas. Dans la pente douce : à gauche de la piste, une **barre rouge** et une **balle blanche**. La
  balle sur la barre : vous êtes sur la pente ; au-dessous, trop haut ; au-dessus, trop bas.
- **De nuit**, des projecteurs au xénon éclairent la piste derrière vous dès l'arrivée en finale. Ils n'éblouissent jamais l'équipage.
- Sur les roues : le **parachute** sort seul sous 195 kt (réduit 3,5 s, puis ouvert), et se largue à 60 kt.

**Au clavier**
- **⇧G** : tout en automatique, de l'orbite à l'arrêt, train et parachute compris. **⇧F4** : vous pilotez, l'autopilote guide ; gardez le nez
  dans l'anneau. **G** : le train. **⇧P** : l'aérofrein.
- **P** : le parachute, roues principales au sol et sous 230 kt ; encore **P** : largué. Il ne sert qu'une fois par vol.
- Roue du vaisseau › Systèmes : portes de soute (en orbite seulement, une minute ; l'air les referme), aérofreins, parachute.

**Dans le poste** *(vérifié à la souris par `shuttle.e2e`, partie « controls » ; les écrans et la visée, partie « return »)*
- Vous êtes assis à la place du commandant, à gauche. **Passez la souris sur une commande** : son nom et sa position s'affichent. Un clic la change ;
  la molette aussi, dans les deux sens. Une commande dont le système n'existe pas encore bouge, et l'infobulle le dit.
- **La visée tête haute** se lit à travers la glace, focalisée à l'infini. Le cercle à ailettes est votre **vecteur vitesse** : là où il est posé, vous
  allez. Le losange est le **guidage** : amenez le cercle dessus. À gauche du cercle, la vitesse en nœuds ; à droite, la hauteur au-dessus de la
  piste, en pieds. En finale raide, le cercle est posé un peu avant la piste ; à la ressource, le losange remonte, suivez-le.
- **Le train** : **ARM** d'abord, puis **DN**. Sans ARM, il refuse et le dit. Le **parachute** : **ARM**, puis **DPY** ; **JETT** le largue.
- **PITCH** et **ROLL/YAW** : **AUTO** rend la main à l'autopilote de rentrée, **CSS** vous la donne.
- **Le levier SPD BK/THROT**, entre les sièges : un clic ou la molette le prend. En plané, il règle l'**aérofrein**, pilote automatique en marche ou non ; en
  montée, la **puissance** des moteurs, de 67 à 104,5 %. Le bouton **SPD BK/THROT AUTO** le rend aux calculateurs. En montée, tenu à la main, plus personne ne
  limite l'accélération à 3 g : réduisez.
- **La situation horizontale et la vitesse** viennent d'instruments qui peuvent se tromper (leçon 8 quater, « Où croit-elle être ? »). Un **drapeau rouge OFF**
  veut dire : cette source ne donne rien, choisissez-en une autre (panneaux F6 et F8).
- **La visée** : **DCLT** retire des chiffres, un cran à la fois ; **TEST** montre sa mire.
- **Les écrans** ont six touches sous leur dalle : la première remonte au menu, les suivantes ouvrent les pages (vol, orbite, OMS/MPS,
  hydraulique, gouvernes, calculateurs, et **OBC**, l'ordinateur de bord Linux : sa console de la navette, son image ; ⌫ coupe ses ordres).
  **Les claviers** parlent aux calculateurs : `SPEC 50 PRO` montre la situation horizontale, `SPEC 78 PRO` les
  systèmes, `RESUME` revient à la page du vol.

![La finale vue du siège, le vecteur vitesse et le guidage dans la visée](progress/navette/n7-finale.jpg)

![Le tableau de bord et le pylône central](progress/navette/n7-tableau.jpg)

**Par `__bh`** : `__bh.settings.vessel = "shuttle"`, puis `__bh.game.glideTo("Edwards")` pour le plané ; depuis l'orbite,
`__bh.game.orbit("earth", { altKm: 340, inc: 51.6 })` puis `__bh.camera.pilot.setAuto("entry")` (le site : `camera.entrySite`). État :
`__bh.camera.shuttle` (`brake`, `chute`), `__bh.camera.entryRun.law` (la rentrée : `range`, `delaz`, `cmd.phase`, `cmd.dref`).

![Mach 15, un virage en S](progress/navette/n3-mach-15.jpg)

![Le parachute ouvert à Edwards](progress/navette/n2-chute.jpg)

## Leçon 8 quater — Les systèmes de la navette

*(Volée par `tests/shuttle-systems-flight.test.ts` ; dans le poste, à la souris, par `shuttle-systems.e2e`.)*

**À comprendre** : la navette est une petite centrale. Trois **piles à combustible** font son électricité, avec de l'oxygène et de l'hydrogène très
froids. Trois **groupes auxiliaires** (APU), qui brûlent de l'hydrazine, font sa pression hydraulique : sans elle, ni gouvernes, ni freins. Des boucles
d'**eau** puis de **fréon** sortent la chaleur : par les **radiateurs** des portes de soute en orbite, par un **évaporateur** d'eau au-dessus de 30 km,
par de l'**ammoniac** plus bas.

**Vous n'avez rien à faire** : un **mécanicien de bord** place les interrupteurs à chaque phase. Vous pouvez en bouger un après lui, il n'y revient pas
avant la phase suivante. Pour tout faire vous-même : **Paramètres › Jeu › Engins spatiaux › Mécanicien de bord de la navette**, désactivé.

| Quand | Ce qu'il fait |
|---|---|
| T−5 min | démarre les trois APU |
| En orbite | les arrête, ferme les portes du ventre, ouvre les viseurs d'étoiles |
| Portes de soute fermées trop longtemps | les ouvre : l'eau de l'évaporateur ne dure qu'une demi-journée |
| 5 min avant le freinage | démarre un seul APU et ferme la soute |
| Sous 230 km | démarre les deux autres |
| Une minute après l'arrêt | les coupe, laisse l'ammoniac refroidir |

**Démarrer un APU à la main** (panneau R2, à droite) : azote du bouilleur, bouilleur, contrôleur sur **ON**, vanne du carburant sur **OPEN**. Le témoin
gris dit qu'il est prêt. **OPERATE** sur **START/RUN**, puis la pompe sur **NORM** : 3 050 psi en quelques secondes. Un plein dure environ 100 minutes : ne
les laissez pas tourner en orbite.

**Une alarme** : un voyant ambre s'allume au centre (panneau F7), les trois boutons **MASTER ALARM** aussi. Appuyez sur l'un d'eux pour couper le son. Le
voyant reste tant que sa cause dure ; la tête haute et la tablette (page **Systèmes**) disent pourquoi, et quel panneau regarder.

| Panne | Ce qui se passe | Ce qu'il faut faire |
|---|---|---|
| Pile à combustible | son bus meurt, avec trois à cinq écrans | fermer sa vanne, **coupler** son bus à un autre (R1, MAIN BUS TIE) |
| APU en survitesse | il se coupe seul, un circuit perdu | OPERATE sur OFF, vanne fermée ; voler doucement |
| Le même, en montée | **un moteur principal garde sa puissance**, bloqué ; les deux autres réduisent pour lui à 3 g | rien : l'orbite reste possible |
| Pompe de fréon | la moitié du refroidissement | pompe **B** (L1) |
| Fuite de la cabine | la pression tombe, 8 psi en une demi-heure environ | la liste de la tablette |
| Feu dans une baie | fumée détectée ; la baie est perdue après 6 min | **ARM**, puis la bouteille (L1) |
| Un calculateur | ses écrans barrés d'une croix, une partie des propulseurs perdue | l'éteindre (panneau O6), donner son écran à un autre |
| Les quatre primaires | **plus rien ne répond** | le bouton **rouge** d'un des deux manches : le secours pilote |

Avec deux circuits hydrauliques, les gouvernes gardent 90 % de leur autorité ; avec un seul, 55 %, et la moitié des freins ; sans aucun, rien.

**Les cinq calculateurs.** Le manche, les gouvernes, les propulseurs et les tuyères passent tous par eux. En montée et en rentrée, quatre volent le même
programme et se surveillent ; le cinquième, le secours, écoute. En orbite, deux volent, un tient les systèmes, deux dorment.

- **Un calculateur tombe** : les autres votent contre lui. Sa colonne s'allume sur la matrice **GPC STATUS** (panneau O1, au plafond) : trois voyants blancs, et le
  jaune qui le désigne. Le voyant **GPC** s'allume au centre. La navette vole normalement, avec un quart des propulseurs en moins jusqu'à l'orbite.
- **L'isoler** : panneau O6, ouvrez le cache et coupez son interrupteur **POWER**. Rendez son écran au clavier : `GPC/CRT`, le calculateur, l'écran, `EXEC`
  (`GPC/CRT` `1` `2` `EXEC` : le calculateur 1 sur l'écran 2).
- **Les quatre tombent ensemble** : agissez en quelques secondes. Cliquez le bouton rouge en haut d'un des manches. Les voyants **BFC** s'allument, deux écrans
  reviennent, et la navette répond. Vous pouvez finir la montée ou vous poser ainsi.
- **En orbite**, le mécanicien de bord recharge les primaires et leur rend le vol, trois minutes au moins après l'engagement du secours. À la main : chaque primaire sur **HALT** 40 secondes, puis
  sur **RUN**, et **BFC DISENGAGE** (panneau F6).

*(Volé par `tests/shuttle-computers-flight.test.ts` : l'orbite atteinte sur trois calculateurs, et sur le secours engagé 3 s après la perte des quatre ; dans le
poste, à la souris, par `shuttle-computers.e2e`.)*

![Le deuxième calculateur perdu : sa colonne sur la matrice ; le secours engagé, un écran barré](progress/navette/n27-calculateurs.jpg)

**Où croit-elle être ?** Trois **centrales à inertie** (panneau O14 à O16) gardent sa position, et dérivent. En descendant, trois aides les corrigent : les
**satellites**, les trois **TACAN** sous 44 km, puis le **guidage micro-ondes** (MLS) dans l'axe de la piste. Tout allumé, l'erreur est de quelques mètres.

- **En orbite, les étoiles** remettent les centrales d'aplomb : deux **viseurs** dans le nez, l'un vers la gauche, l'autre vers le haut. Roue → **Systèmes → Recaler
  sur les étoiles** : la navette se tourne d'elle-même vers deux étoiles brillantes, les garde douze secondes, puis les centrales se recalent en une minute. Une
  main sur le manche ou ⌫ annule. Le mécanicien de bord le fait tout seul, sans tourner, dès qu'une centrale a dérivé de 0,05°. À la main : `SPEC 22 PRO`,
  `ITEM 3 EXEC` et `ITEM 4 EXEC` lancent les viseurs ; deux étoiles dans la table, « ALIGN ENA » s'allume ; `SPEC 21 PRO`, `ITEM 16 EXEC`.
- **Aides coupées** (panneaux O7 et O8) : l'erreur grandit, et l'autopilote vole juste… vers le mauvais endroit : la navette se pose à côté de la piste. La page
  **HORIZ SIT** (`SPEC 50 PRO`) montre ce que chaque aide corrige.
- **Le canal du MLS** est celui de la piste : le mécanicien de bord le règle en rentrée. Un mauvais canal, et il se tait.
- **Les deux sondes** sortent sous Mach 5 (panneau C3) : sans elles, plus de vitesse ni d'incidence mesurées ; l'écran marque **NAV**, ou un drapeau rouge.

**Les radios** : la **bande S** par les satellites relais, l'**UHF** près du sol, l'antenne **Ku** au bout de son mât, qui sert de **radar** ou de voix, pas des deux à
la fois. Toutes coupées, Houston ne vous entend plus et se tait ; un message le dit, et un autre quand la liaison revient.

**La lumière du poste** : chaque lampe a son interrupteur et son bouton. **GLARESHIELD** (O6 et O8) sous l'auvent, **SEAT/CENTER CONSOLE** au-dessus des sièges ou du
pylône, **SIDE CONSOLE** sur les murs, **FLOOD** au poste arrière. Pour un atterrissage de nuit, baissez tout sauf les instruments.

*(Navigation : `tests/shuttle-navigation.test.ts`, deux planés jusqu'au sol, avec et sans les aides ; leviers : `tests/shuttle-levers.test.ts` ; à la souris :
`shuttle-levers.e2e`.)*

![Les aides à l'atterrissage coupées, la visée allégée, les sondes sorties](progress/navette/n30-instruments.jpg)

![Le poste éclairé par ses lampes : toutes, une seule, aucune](progress/navette/n32-lampes.jpg)

**Les pages des calculateurs** : `SPEC 66 PRO` la cabine, `67` l'électricité, `68` les réservoirs froids, `78` et `79` les résumés, `86` les APU et
l'hydraulique, `88` le refroidissement. Une flèche marque une valeur hors limites.

**Les pannes** suivent le réglage **Pannes** des engins spatiaux (aucune par défaut). Une panne tout de suite, pour s'entraîner :
`__bh.camera.systemsFail("fuelCell")` (`apu`, `freon`, `cabinLeak`, `avFire`, `bus`, `gpc` ; `gpcSet` : les quatre primaires, jamais tirée au sort).

![Un APU démarré : 3 050 psi sur le premier circuit, les deux autres au repos](progress/navette/n10-r2.jpg)

![Les pages des calculateurs](progress/navette/n10-pages.jpg)

![Une pile perdue : ses écrans noirs, l'alarme](progress/navette/n10-alarme.jpg)

## Leçon 8 quinquies — Amarrer la navette à l'ISS

*(Volée par `tests/shuttle-docking.test.ts`, explorée par `shuttle-dock-explore`, regardée dans le jeu par `shuttle-docking.e2e`.)*

**But** : l'anneau de la soute dans le port avant de la station, à 3 cm/s.

**À comprendre** : le port de la navette est **dans sa soute**, au bout d'un tunnel derrière la cabine. Elle vient donc le **dos** à la station, et on la
pilote du **poste arrière**, en regardant par les fenêtres du plafond. Soute fermée, rien ne s'accroche. Elle est lourde (115 t) : elle touche dix fois plus
doucement que le Ranger.

**Y aller** : la scène « La navette s'amarre à l'ISS » de l'écran-titre. Depuis une orbite quelconque : cible **ISS**, puis **B** ; elle fait
tout le rendez-vous.

**Avec l'autopilote (B)**, il faut environ neuf minutes, le temps accéléré par moments :

| Étape | Ce qu'elle fait | Pourquoi |
|---|---|---|
| Sous la station | elle monte jusqu'à 183 m sous elle, la soute vers le haut | la gravité la freine toute seule |
| Le retournement | un tour complet sur place, à 0,75°/s | l'équipage de la station photographie les tuiles du ventre |
| Le quart de tour | de dessous à devant, en 110 m de rayon à la fin | elle rejoint l'axe du port, le nez vers le ciel |
| L'axe | 20 m : attente ; puis de plus en plus lentement | on vérifie l'alignement avant de toucher |
| Le contact | 3 à 5 cm/s, à moins de 6 cm du centre | les crochets se ferment |

À moins de 76 m, elle passe en **LOW Z** : les propulseurs qui soufflent vers la station se taisent. **⌫** rend la main à tout moment.

**À la main** : **V** jusqu'à la vue cabine, vous êtes au **poste arrière**, face à la soute. Là, six touches font bouger la navette **dans le sens où vous
regardez** : **K** monter (vers la station), **I** descendre, **J** et **L** gauche et droite, **H** et **N** avancer et reculer. Les autres touches vous font marcher.

1. Tenez l'attitude sur l'horizon : **roue du vaisseau › Tenue sur l'horizon (LVLH)**. Elle est déjà mise dans la scène et après un passage de l'autopilote. Sans
   elle, la station semble tourner de 4° par minute.
2. **Une petite pression, puis attendez.** Corrigez un seul axe à la fois.
3. Tenez **10 cm/s à 20 m**, puis **3 à 5 cm/s au contact**, écart sous 30 cm, angle sous 10°. Volé ainsi par le test depuis 12 m : 92 pressions, contact à 3,7 cm/s, 7 cm d'écart.

L'écran **REL NAV** s'affiche tout seul près de la station (`SPEC 33 PRO` au clavier d'un calculateur) :

| Ligne | Ce qu'elle dit |
|---|---|
| RNG, RDOT | la distance au port (en pieds), et la vitesse à laquelle elle change : négative, on approche |
| V BAR, R BAR, H BAR | où vous êtes : devant, dessous, de côté ; VDOT, RADOT, HDOT : vos vitesses |
| PORT, OFF, ANG | sur l'axe : ce qui reste, l'écart, l'angle |

La courbe pointillée du dessin dit où vous irez **si vous ne touchez à rien**.

**Les caméras** : le bouton **Caméras de l'amarrage** du panneau (ou la roue du vaisseau) monte l'approche comme un film : la fenêtre de la station pendant le
retournement, la poutre, la soute, l'anneau aux derniers mètres. Un second appui ramène au poste arrière.

**La nuit** : les sept projecteurs de la soute et celui de l'anneau s'allument (panneau A7), avec les deux lampes de la station.

**Erreurs courantes** :
- fermer la soute en étant amarré : c'est refusé, l'anneau est dedans ;
- pousser sans cesse : 1 t d'ergols par réservoir s'épuise. Une impulsion, puis on attend ;
- venir vite et freiner tard : les jets de freinage soufflent sur la station.

![Le retournement, la poutre, la soute, l'anneau](progress/navette/n12-amarrage.jpg)

![Le poste arrière et la page REL NAV](progress/navette/n12-poste.jpg)

## Leçon 8 sexies — Prendre Hubble avec le bras robotique

*(Volée par `tests/shuttle-arm-flight.test.ts`, explorée par `shuttle-arm-explore`, regardée dans le jeu par `shuttle-arm.e2e`.)*

**But** : saisir Hubble, 11 tonnes, et le poser debout dans la soute, comme Atlantis en mai 2009 (STS-125).

**À comprendre** : le bras a six articulations et 15 m de portée. Il est couché sur le bord gauche de la soute. Au bout, un **collet** : trois fils qui se
referment sur une goupille de Hubble. Le bras ne va pas chercher loin : c'est **la navette** qui vient d'abord sous Hubble, puis le bras fait les derniers mètres.

**Y aller** : la scène « La navette et Hubble » de l'écran-titre. Une carte **Bras robotique** s'affiche en bas à gauche. Le bouton en couleur est l'étape suivante.

| Bouton | Ce qu'il fait | Durée |
|---|---|---|
| **Approcher Hubble** | la navette vient dessous, sur ses petits propulseurs, et reste là | ≈ 2 min, 44 kg d'ergols |
| **Saisir Hubble** | le bras tourne autour, s'arrête à 1,80 m, avance droit sur la goupille, ferme le collet | ≈ 1 min 50 |
| **Poser en soute** | Hubble descend sur son berceau ; trois verrous se ferment | ≈ 1 min 45 |
| **Lever Hubble** | les verrous s'ouvrent, Hubble remonte | ≈ 1 min 35 |
| **Lâcher Hubble** | le collet s'ouvre, le bras recule | ≈ 1 min 15 |
| **S'éloigner de Hubble** | la navette recule de 40 m sur ses petits propulseurs : assez pour tourner sans le toucher | ≈ 2 min |
| **Ranger le bras** | il se recouche, ses verrous se ferment, il se replie | ≈ 1 min 30 |

**Hubble se cogne.** Lâché, il a sa masse et sa forme : si la navette le touche, il s'éloigne et se met à tourner, et un message donne la vitesse du choc. Un Hubble
qui tourne est bien plus dur à saisir : à la main, venez à moins de 0,3 m/s.

**Tant que Hubble est tenu ou que le bras est sorti, la soute ne se ferme pas.** Et la navette n'est plus la même : dix pour cent de masse en plus, tout en haut.

**À la main** : **Prendre en main**. Les touches des propulseurs passent au bras : **I K J L H N** déplacent sa main, **W S A D Q E** la tournent. Trois façons,
sur le panneau A8 du poste arrière ou par TARS : dans les axes de la navette, dans ceux de la main, une articulation seule.

1. Regardez par la **caméra main** : la goupille doit être au centre, droite.
2. À moins d'un mètre, le bras ralentit tout seul à 5 cm/s.
3. Goupille à moins de **10 cm** et **15°** : fermez le collet (panneau A8, ou « snare » par TARS). Trop loin, il se referme sur le vide et se rouvre.

**Les caméras** : **main** (sur le poignet, elle voit la goupille), **coude** (elle voit la charge), **poste arrière** (les fenêtres du plafond).

**Les deux moniteurs** du poste arrière, à droite des fenêtres (panneau A3), montrent ces caméras sans quitter les commandes : la main en haut, le coude en
bas. Un clic sur l'écran passe à la caméra suivante : A et D aux coins avant de la soute, B et C à l'arrière, coude, main, axe du port. Sur « auto », la
navette choisit : à l'approche de la station, l'axe du port et la soute. Les boutons à droite de l'écran : marche, réticule, luminosité, contraste.

**Les chiffres orange** : la distance du radar (milliers de pieds) et sa vitesse (pieds par seconde) entre les fenêtres, antenne Ku sortie ; la place de la main,
ses angles ou une articulation au-dessus du panneau A8 (bouton « PARAMETER », les chiffres du bras sur les pages `SPEC 94` et `SPEC 169`) ; l'heure et le chronomètre à droite.

**Erreurs courantes** :
- « Hubble est hors de portée » : approchez d'abord la navette ;
- « le bras s'arrête : trop près de… » : il garde 12 cm avec tout. Repartez dans l'autre sens ;
- **⌫** arrête tout, l'approche comme le bras ; Hubble reste tenu.

![Hubble tenu au-dessus de la soute](progress/navette/n11-hubble.jpg)

![La caméra de la main, le poste arrière](progress/navette/n11-bras.jpg)

![Les moniteurs et les compteurs du poste arrière](progress/navette/n21-television.jpg)

## Leçon 9 — Se poser sous moteur sur la Lune (Lander)

**À comprendre** — sans air, on freine au moteur jusqu'au sol. La descente : une croisière, une **poussée
d'orbite de descente** si la périapside passe trop haut, le **freinage**, un **stationnaire** au-dessus du point,
le **toucher à 0,8 m/s**. Le panneau DESCENTE du Lander compte les **secondes de stationnaire** qui restent (ambre
sous 60 s, rouge sous 30 s : « posez-vous ou interrompez »).

![Le désignateur de point d'atterrissage (LPD) en descente](progress/vaisseaux/X1d-lpd.jpg)

**Au clavier**
- **8** : stationnaire (maintien de position). **F7** : descente et atterrissage. Sous **5 km**, le **LPD** : W/S
  (Z/S) avance / recule le point visé, A/D (Q/D) le décale à gauche / à droite (une croix dans un cercle au sol, ambre
  une fois déplacé) ; « avant » = le sens de la vitesse horizontale (sinon le cap) ; portée ≤ max(250 m, la hauteur).
  Par code, après un pas sous `land` : `c.lpdOrder = { fwd: 300, right: 0 }` (mètres) ; `c.landRun.moved`.
- À la main : la vitesse verticale au **taux de chute** du HUD (Approche, sous 5 km), la vitesse latérale annulée
  (la portée de dérive), toucher sous 3 m/s.

**Par `__bh`**

```js
__bh.settings.vessel = "lander";                        // attendre __bh.fleet.active === "lander"
__bh.game.hoverOver("moon", 0.674, 23.473, 1.5);        // 1,5 km au-dessus de Tranquillité, stationnaire engagé
const c = __bh.camera; __bh.freeze(true);
c.pilot.auto = "none"; c.pilot.setAuto("land");
for (let i = 0; i < 30 * 300 && !c.ourLanded && !c.airFlight.failure; i++) __bh.step(1 / 30);
```

**Verdict au toucher** (réglage `crashSpeed` = 4,5 m/s) : ≤ 3 m/s posé, ≤ 4,5 m/s dur, au-delà écrasé ; le Lander
bascule au-delà d'environ 44° d'inclinaison (calcul).

**Erreurs** : `hoverOver` remplit les réservoirs (un vaisseau lourd peut manquer de poussée : « the engine … cannot
hold the weight ») ; hors autopilote, descendre plus vite que 80 % de la vitesse de crash déclenche la protection du
sol (armée en Assisté, Débutant, et en Réaliste par défaut), qui remet en stationnaire.

## Leçon 10 — Décoller vers l'orbite

**À comprendre** : on monte d'abord à la verticale pour sortir de l'air épais, puis on **bascule** progressivement
vers l'horizon (le *virage gravitationnel*) pour prendre la vitesse orbitale (~7,7 km/s sur Terre, ~1,6 km/s sur la
Lune). Mesuré (VAISSEAUX.fr.md) : de Tranquillité vers 100 km, 2 042 m/s pour un minimum théorique de 1 718.

**Au clavier** : **U** — sans objectif, la montée vise **3 % du rayon hors de l'air** (≈ **52 km** sur la Lune, rayon
1 737 km) ; la rubrique « Décoller » de l'ordinateur de vol propose 200 km ; 100 km est l'objectif de la leçon de l'école.
Par code : `c.launchGoal = { altKm: 100, incDeg: null }` **avant** `setAuto("takeoff")` — il reste d'un vol à l'autre.
Puis la bascule et la circularisation.
Sur une piste avec de l'air, le Ranger roule, se cabre à 110 m/s et monte. Le compte rendu donne une note sur 20
(le rendement : 20/20 dès 85 %).

**Le Lander posé décolle à la verticale** : sur ses quatre blocs, il monte d'abord sur sa poussée vectorée, à plat sur son
cap (comme en stationnaire), à 4 m/s puis plus vite avec la hauteur (40 m/s au plus) ; à **200 m**, la loi de montée
prend la main — le nez bascule vers la poussée en quelques secondes, puis la montée et la bascule comme ailleurs. Jusqu'au
11 novembre 2026, il restait posé, poussée nulle (la loi voulait d'abord tourner le nez, ce qu'un appareil posé ne fait
pas). Vérifié en jeu le 11 novembre (e2e `apprendre-vaisseaux`, leçon 10) : le Lander comme le Ranger, de Tranquillité,
atteignent l'orbite de 100 km.

**Le train** : pendant le décollage automatique, l'autopilote le manœuvre seul (G est refusé) ; il le rentre dès 15 m
au-dessus du sol (depuis le 4 déc. 2026, `tests/takeoff-flight.test.ts` ; avant, il restait sorti jusqu'à 600 m). Le Lander,
sur ses pieds, n'a pas de train à rentrer.

**Par `__bh`** (le Lander ou le Ranger) : `__bh.game.land("moon", 0.674, 23.473)` ; `c.launchGoal = { altKm: 100, incDeg: null }` ;
`p.auto = "none"; p.setAuto("takeoff")` ; réussi quand `status().status === "orbit"` et `orbit.circular.km` ≈ 100 (le
test de l'école : périapside > 80 km) — le décollage devient `circularize` puis souvent `node`.

## Leçon 10 bis — La navette sur son pas de tir : le compte à rebours, le décollage

*(Jouée par `shuttle-aborts.e2e`, `tests/shuttle-aborts*.test.ts`, `launchpad.e2e`, `shuttle-launch.e2e`, `launch-fx.e2e`, `launch-cameras.e2e`, `tests/shuttle-launch-flight.test.ts` et l'explorateur `launchpad-explore`.)*

**À comprendre** : debout sur son pas, la navette repose sur ses deux propulseurs, boulonnés à la plate-forme par huit plots. Rien ne la
lâche avant la fin du compte, même ses moteurs à fond. Autour d'elle, quatre pièces doivent s'écarter :
- la **tour tournante**, qui couvre la soute : ouverte la veille du départ. Fermée, elle interdit le compte ;
- le **bras d'accès**, par où l'équipage est monté : il se retire à T−7 min 24 ;
- la **coiffe d'évent**, sur la pointe du réservoir : relevée à T−2 min 30 ;
- le **bras d'évent d'hydrogène** : il tombe au décollage.

**Y aller** : la scène « Kennedy : la navette sur le pas de tir 39A » de l'écran-titre, ou, la navette choisie, **roue du vaisseau › Navette › Pas de tir**.
Deux pas : **39A** et **39B**.

**La carte du pas** montre l'horloge, la prochaine étape, et les touches :
- **Lancer le compte : T−9 min**, ou **Depuis T−2:35** pour aller plus vite ;
- **Arrêter le compte**, puis **Reprendre** ; **Remettre au départ** ;
- la tour, le bras et la coiffe, un par un, quand le compte est arrêté ;
- les **projecteurs**, allumés tout seuls la nuit.

Pendant le compte, les bras obéissent au compte. Si l'un a été remis contre la navette pendant un arrêt, il repart à la reprise.

**L'allumage** : les trois moteurs principaux s'allument à **T−6,6 s**. Arrêter le compte après, c'est les couper : il faut alors **Remettre au
départ**. À **T0**, les boosters s'allument, les plots lâchent, et plus rien ne les arrête pendant deux minutes.

**Ce qu'on voit** : l'eau inonde la plate-forme à T−16 s, les étincelles brûlent l'hydrogène perdu à T−10 s. À l'allumage, la vapeur sort de la
tranchée au sud, la glace tombe du réservoir, et toute la pile penche de 65 cm vers le réservoir avant de revenir droite, juste à T0 : du siège, on
le sent. Puis la fumée des boosters sort au nord et noie le pas ; la colonne reste dans le ciel et dérive avec le vent du jour. De nuit, la flamme
éclaire la fumée, le pas, la lagune et le dessous des nuages. Vers T+49 s, au passage du mur du son, deux anneaux de vapeur entourent la navette
quelques secondes. À la séparation, de petits moteurs écartent les boosters dans un éclair d'une seconde. C'est pour l'œil seulement : rien de tout
cela ne change le vol.

**Le regarder comme à la télévision** : la touche **Caméras du lancement** de la carte. Elles se succèdent sur l'horloge, du compte à l'extinction. Le
son arrive avec son retard : quatorze secondes depuis la plage. Au siège, vous l'entendez tout de suite.

**La montée**, si on la laisse au guidage (c'est l'autopilote « décollage », il s'engage seul) :

| Temps | Ce qui se passe |
|---|---|
| T+8 s | le roulis : la navette passe sur le dos et part vers son orbite |
| T+39 à T+69 s | les moteurs réduisent pendant que l'air appuie le plus fort (environ 30 kPa) |
| T+2 min 04 | les deux boosters sont largués, vers 45 km |
| T+5 min 45 | roulis tête en haut |
| vers T+7 min 20 | les moteurs réduisent encore, pour ne jamais passer **3 g** |
| vers T+8 min 25 | extinction, à 110 km et 7,6 km/s |
| 18 s après | le réservoir est largué ; les moteurs orbitaux arrondiront l'orbite une demi-heure plus tard, tout seuls |

**L'orbite** se choisit avant de partir, dans l'ordinateur de vol (« Décollage » : hauteur et inclinaison), de 185 à 600 km. Sans choix : 300 km
et 51,6°, celle de la station. On n'atteint pas une inclinaison plus petite que 28,6°, la latitude du pas.

**Partir vers l'ISS** : la touche **Vers l'ISS** de la carte. On ne rejoint pas la station n'importe quand : il faut partir quand la Terre, en tournant,
amène le pas sous son orbite. Cela arrive **une fois par jour**, pendant quelques minutes. Le compte attend donc à T−9 min, et le temps file tout seul
jusqu'à cette fenêtre (quelques heures à quelques jours de jeu, moins d'une minute pour vous). Puis il repart, et tout s'enchaîne :
- la montée vise le **plan de la station**, de 50 à 200 km sous elle ;
- plus bas, on tourne plus vite : la navette la rattrape en une demi-journée à un jour ;
- le rendez-vous puis l'amarrage se font seuls (leçon 7), ou à la main si vous reprenez le manche.

De l'attente aux crochets : environ une demi-heure. Il reste de quoi rentrer. Pour le retour : **Désamarrer**, puis **⇧G**. **⌫** pendant l'attente l'annule.
La mission « Un vol complet : le pas de tir, l'ISS, la piste » enchaîne les trois. *(Jouée par `shuttle-iss.e2e` jusqu'aux crochets, et de bout en bout, retour
compris, par `tests/shuttle-mission.test.ts`.)*

![La fenêtre de tir vers l'ISS : l'attente, le compte de nuit, le décollage, l'amarrage](progress/navette/n15-iss.jpg)

**Piloter à la main** : la touche de la carte (ou **⌫**) rend le manche. Les moteurs gardent leur programme et s'éteignent d'eux-mêmes à la bonne
vitesse ; à vous de garder le nez sur la trajectoire. **Rendre au guidage** (ou **U**) : il corrige aussitôt depuis l'endroit où vous êtes.

**À éviter** : reprendre la main avant la séparation des boosters.

**Si un moteur s'arrête** : la touche **Perdre un moteur** de la carte le simule. L'alarme sonne, les deux
autres passent à 109 %. On ne peut rien faire tant que les boosters brûlent. Dès qu'ils sont partis, le guidage choisit seul la meilleure voie :

| Panne vers | Ce qu'il fait | Ce qui se passe |
|---|---|---|
| T0 à T+2 min 20 | **retour à Kennedy** (RTLS) | elle s'éloigne encore, puis fait **demi-tour moteurs allumés** vers T+6 min ; extinction vers T+11 min, à 70 km ; le réservoir part ; elle tombe, se cabre à 50°, casse sa chute à 2 g et plane jusqu'à la piste |
| T+2 min 20 à T+3 min 50 | **traversée de l'Atlantique** (TAL) | extinction à 6,9 km/s, un peu trop lente pour une orbite, puis la rentrée normale jusqu'à Istres (Morón, Banjul ou Dakar pour d'autres orbites) : 36 minutes en tout |
| T+3 min 50 à T+4 min 30 | **orbite basse** (ATO) | 195 km au lieu de 300, arrondie par les moteurs orbitaux |
| après | **votre orbite** | sur deux moteurs, une minute plus tard que prévu |

**Un seul tour** (AOA, la touche **Abandon : un tour de Terre**, dès que l'orbite basse est possible) : la navette arrondit son orbite à 195 km, freine presque
aussitôt et rentre au premier passage, 1 h 45 environ après le décollage. Elle choisit la piste la plus proche : White Sands au Nouveau-Mexique pour l'orbite de
la station, Kennedy pour une orbite à 28,5° (jouée par `tests/shuttle-once-around.test.ts`).

La carte montre les abandons encore possibles ; on peut en demander un soi-même, même avec trois moteurs. Le retour à Kennedy n'est plus possible après
**T+4 min 20** environ : Houston l'annonce (« point de non-retour »). Une fois le demi-tour commencé, on ne change plus d'avis.

**Si un deuxième moteur s'arrête** (la même touche, une seconde fois) : le guidage garde sa route si un seul moteur y suffit encore. Sinon, c'est
l'**abandon de dernier recours** : la navette monte sur son dernier moteur, se remet sur le ventre et se tourne vers la côte. Quand elle retombe, le moteur
s'éteint vers 65 km, le réservoir part, elle se cabre et casse sa chute (3,3 g le plus souvent, 3,7 au pire essayé ; elle se brise à 3,8).

| Deuxième panne vers | Où elle finit (orbite à 51,6°) |
|---|---|
| avant T+3 min 15 | aucune piste à portée : **l'équipage saute** au-dessus de l'Atlantique |
| T+3 min 20 à T+5 min 50 | une piste de la côte : Cherry Point, Oceana, Wallops, Gabreski, Cape Cod, Pease, puis Halifax |
| après T+5 min 50 | la traversée vers Istres ; à partir de T+6 min 40 environ, votre orbite |

Ces heures valent pour deux pannes au même moment. Si la première est venue bien plus tôt, la navette est plus lente et finit plus souvent en mer. Vers une
orbite à 28,5°, elle part plein est, loin des côtes : la mer, puis Banjul après T+5 min 50.

**Sauter de la navette** : en vol plané, sous **9 150 m**, à moins de 270 m/s et au-dessus de 2 500 m. Deux fois **⇧⌫** en moins de 2 s, ou la roue
(« Évacuer »), ou TARS. Le panneau latéral saute à 2 s, la perche sort à 4 s, le premier part à 6 s, puis un toutes les 11 s ; vous êtes le commandant, le
dernier. Le parachute s'ouvre seul à 4 270 m. Sous la voile, le temps s'accélère jusqu'à la surface, puis le bilan s'affiche. Quand l'autopilote de rentrée n'a
aucune piste à portée, l'équipage saute tout seul vers 8 400 m ; à la main, Houston vous le conseille et c'est à vous de le faire.

**Au poste** : panneau F6, la molette **ABORT MODE** (RTLS, TAL, ATO) puis le bouton **ABORT**. Au centre, les trois boutons **MAIN ENGINE SHUT DOWN** arrêtent
chacun leur moteur ; celui du moteur perdu s'allume en rouge.

Après le largage du réservoir, l'autopilote de rentrée prend la piste tout seul. À la main, il faut l'engager soi-même (**⇧G**).

**Le retour à Kennedy à la main** (**⇧F4**, dès la montée) : le guidage montre, vous volez. Vu de votre siège, un **anneau** dans la vitre dit où mettre le
nez, et son trait où mettre le toit ; l'écran de vol porte les mêmes ordres : **trois aiguilles magenta** autour de la boule (tangage, lacet, roulis). On vole
vers l'aiguille.

1. **Le demi-tour**, vers T+6 min : suivez l'anneau, il tourne de 10° par seconde. Le réservoir pèse lourd : petits coups de manche.
2. **Le nez baissé** : cinq à dix secondes avant l'extinction, l'anneau descend d'un coup vers la trajectoire. Suivez-le **moteurs allumés** : après
   l'extinction, les seuls propulseurs ne tournent plus la navette et son réservoir vide (l'aide limite alors le manche à ce qu'ils savent arrêter).
3. **La chute** : nez à 50°, puis la ressource à 2 g. Ne poussez pas avant l'anneau.
4. **Les virages** au-dessus de Mach 1,5 : engagez le roulis doucement. Les commandes tournent la navette autour de sa trajectoire, et le lacet n'a que
   ses propulseurs pour suivre ; plus d'un degré et demi de dérapage à Mach 5, elle se brise.
5. **La finale** : l'anneau descend jusqu'à l'arrondi ; le train sort seul (ou à la touche **G**, si vous avez coupé le train automatique).

*(Volée à la main par `tests/shuttle-hand.test.ts` — la montée jusqu'à l'orbite, le retour jusqu'à l'arrêt — et dans la page par l'e2e `shuttle-hand`.)*

![Le demi-tour et la finale, vus du siège : l'anneau dans la vitre](progress/navette/n28-main.jpg)

**Lire ses écrans** : les calculateurs changent de page tout seuls (jouée par `shuttle-climb-screens.e2e`).

| Page (mode) | Quand | Ce qu'on y lit |
|---|---|---|
| **LAUNCH TRAJ** (101) | sur le pas | le compte, l'orbite demandée |
| **ASCENT TRAJ 1** (102) | sous les boosters | hauteur contre vitesse au sol ; le triangle est la navette, les deux ronds l'endroit où elle sera dans 15 et 30 s |
| **ASCENT TRAJ 2** (103) | sur les moteurs seuls | hauteur contre vitesse inertielle ; le trait plein est le chemin prévu par le guidage, son rond l'extinction |
| **RTLS TRAJ** (601, 602) | retour à Kennedy | vitesse vers la piste contre distance : l'extinction vient quand le triangle touche la ligne |

Le tireté des pages 101 à 103 est une montée de référence de la NASA, plein est : la vôtre passe un peu plus bas vers la fin, c'est normal. À droite :
poussée, ergols restants, temps avant la séparation ou l'extinction, abandons encore possibles (une étoile). Les écrans de vol disent « DAP Auto » tant que
le guidage vole, « CSS » quand vous tenez le manche ; les moteurs restent « Auto » dans les deux cas.

![Les pages de la montée et du retour, et l'écran de vol](progress/navette/n9-ecrans-montee.jpg)

**Par `__bh`** : `__bh.game.pad("place", { pad: "lc39a" })`, puis `__bh.game.pad("start", { from: 155 })` ; `__bh.game.pad()` donne l'état.

![La navette sur le pas de tir 39A](progress/navette/n5-jour.jpg)

![Le décollage de nuit, vu du château d'eau](progress/navette/n6c-nuit.jpg)

## Leçon 11 — L'Endurance, l'anneau, Gargantua

- **L'Endurance** (900 t, 0,24 g, 1,5 g de limite) ne se pose pas, ne rentre pas, tourne lentement. **⇧[ ⇧]**
  changent la rotation de l'anneau (1 g ≈ 5,5 tr/min) ; **B** s'amarre à elle même en vrille (leçon de l'école :
  « It is not possible. — No, it is necessary. »).
- **Près de Gargantua** : le temps du vaisseau ralentit (dτ/dt au HUD, l'horloge de la Terre qui prend de l'avance) ;
  sur Miller, « une heure vaut sept ans sur Terre » est la phrase du film ; dans le jeu, par la physique de ce trou noir
  (orbite à 10 M, spin 0,998), une heure y vaut environ **1 h 11** au loin. **0** (approche),
  **⇧0** (orbiter la cible), et l'ordinateur de vol (O) pour les poussées autour des mondes.
- **Le trou de ver** : `__bh.game.wormhole("ours")` place devant la bouche ; dans la gorge, aucun autopilote ne vole.

## Leçon 12 — Les pannes

Réglages › Jeu › Engins spatiaux › **Pannes** (aucune par défaut). Une panne allume l'**alarme principale** (Entrée
l'acquitte) et sa **checklist** (page CKL des écrans, ou M › Systèmes). Les pannes : moteur éteint (relance : une
chance sur trois de rester à 50 %), propulseur RCS bloqué (isoler le quad), gyroscope, court-circuit, fuite d'O₂,
épurateur ; batterie à plat : plus de RCS. La leçon « Les urgences » de l'école en fait voler deux.

## Leçon 13 — S'entraîner avec l'école spatiale

Tab maintenu › École et défis › **École de vol** : **vingt leçons**, chacune avec sa mise en place : 1 l'attitude et
le RCS · 2 les maintiens et le SAS · 3 monter et descendre · 4 circulariser et Hohmann · 5 le changement de plan ·
6 le rendez-vous · 7 l'amarrage à la main · 8 la désorbitation et la rentrée · 9 le plané et la piste (Ranger) ·
10 la descente lunaire avec le LPD (Lander) · 11 le décollage et l'ascension · 12 l'amarrage à l'Endurance en vrille ·
13 l'assistance gravitationnelle · 14 voler près de Gargantua · 15 les urgences ; et cinq pour la **navette** : 16 en orbite (la soute,
les moteurs orbitaux) · 17 le décollage · 18 vers la station · 19 Hubble et le bras · 20 l'atterrissage. Modes **Guidé** (TARS vole ses étapes
puis vous laisse les vôtres), **Démonstration** (TARS vole tout), **Essai** (vous seul) ; une étape est réussie quand
ce qu'elle demande tient un instant, et une note sur 20 conclut.

**Par `__bh`** : `__bh.flight.school.space(id, mode)` — id `"attitude"`, `"holds"`, `"orbit-basics"`, `"hohmann"`,
`"plane"`, `"rendezvous"`, `"docking"`, `"entry"`, `"glide"`, `"lunar-descent"`, `"ascent"`, `"endurance-dock"`,
`"slingshot"`, `"relativity"`, `"emergencies"`, `"shuttle-orbit"`, `"shuttle-launch"`, `"shuttle-docking"`, `"shuttle-hubble"`,
`"shuttle-landing"` ; mode `"guided"`, `"demo"`, `"try"` ; pour suivre l'étape :
`__bh.camera.spaceCourse` (`step`, `stepT`, `results`, `done`) — `__bh.flight.school.state()` est l'école des avions.

**Progression conseillée** : leçon 1 en Réaliste (pour sentir le vide sans SAS), puis Assisté pour les leçons 2 à 6 ;
l'école 1 à 4 en Essai ; le rendez-vous et l'amarrage (B
d'abord, puis à la main) ; la rentrée (⇧G, puis assistée avec ⇧F4) ; la Lune avec le Lander ; Réaliste ; l'Endurance
et Gargantua.

## Vérifié en jeu

Les recettes de ce cours ont été volées telles quelles par l'e2e `tests/e2e/apprendre-vaisseaux.e2e.test.ts`
(6 novembre 2026, kerr-mini, plein écran ; captures dans [apprendre-vaisseaux.html](apprendre-vaisseaux.html) et
`progress/apprendre/`) — 8 sur 8 :

| Leçon | Résultat mesuré |
|---|---|
| 1–2 — rotation arrêtée, rétrograde tenu | 0,075 → 0,001 rad/s par `spaceRecoverStart()` ; rétrograde à 0,0° |
| 3 — l'apoapside à 600 km | coupée 28 km avant : 600 km |
| 4 — CIRC | terminé de lui-même ; `orbit.circular` 587 ± 1 km (Pe/Ap géodésiques : 588/608) |
| 5 — changement de plan de +10° (`plan_maneuver`) | 51,60° → 61,60°, 1 336,7 m/s (2 v sin 5°) |
| 7 — amarrage à l'ISS | capturé à IDA-2, 0,08 m/s |
| 8 — rentrée et plané du Ranger | posé à Edwards, 0,2 m/s |
| 9 — le Lander à Tranquillité, LPD +300 m | posé à 0,8 m/s, à 300,2 m du site |
| 10 — décollage lunaire (Lander posé, puis Ranger) | Lander : +10 m en 3 s, orbite 100,0 ± 0,04 km (Pe 100,1 / Ap 101,0, note 20/20) ; Ranger : 100,0 ± 0,04 km (11 nov. 2026) |

Non vérifiés en jeu : l'aller vers la Lune planifié, l'amarrage à la main, la finale à la main, l'Endurance et
Gargantua, les pannes ; **la leçon 6 bis** (points de Lagrange, missions HALO/LIBRATION, autopilote Halo, maintien à
poste au point et auprès de JWST — écrite le 24 novembre 2026 d'après le code et ses tests unitaires ; l'e2e
`lagrange-jwst` tient l'autopilote Halo 10 jours mais n'est pas encore relancé, et `apprendre-vaisseaux.e2e.test.ts` ne
vole pas encore ces recettes).

---

# Partie II — La référence

## 1. Les appareils

`VesselId = "ranger" | "lander" | "endurance" | "shuttle" | "f35" | "a320"` (`src/vessels.ts` ; la navette : §1.0). `SPACECRAFT` = les quatre premiers,
toujours quelque part dans la flotte ; `isAircraft` = les deux derniers, posés sur une piste quand on les choisit ;
`isPlane` = le Ranger et les avions (loi avion par défaut, piste). Spécifications : `VesselDef` (`vessels.ts`).

**⌫ et le changement d'appareil, prouvés** (PLAN-VERIFICATION-REELLE V6, 8 déc. 2026) : la partie « vol » de ⌫ est
`releaseFlight` (`controller/release.ts` : maintien, autopilote, récupérations, puis les modes d'un avion), appelée par
`releaseControls` de `main.ts` ; `switchVessel` remet autopilote, maintien et récupération à zéro dans ses deux branches.
L'explorateur `tests/verify/vessel-explore.test.ts` (Ranger, Lander, Endurance au-dessus de la Lune) vérifie, après chacun des
12 autopilotes, 9 maintiens et la récupération, que ⌫ ne laisse rien et qu'un vaisseau pris ne vole rien de l'autre (198
séquences), et que l'état reste borné (autopilote et maintien connus, manette dans [0, 1], position finie).

| | Ranger | Lander | Endurance |
|---|---|---|---|
| Masse pleine (ergols compris) | 40 t | 160 t | 900 t |
| Part de la poussée « Crew » à pleins réservoirs (`accel`) | 1 | 0,75 | 0,12 |
| Poussée niveau de la mer / vide (`slThrust`) | 0,9 | 0,85 | 0,4 |
| Retard de la manette (`spool`, τ) | 0,4 s | 0,3 s | 1,5 s |
| Agilité (× réglages de rotation du Ranger) | 1 | 0,55 | 0,2 |
| Moteurs / tuyères RCS dessinés | 2 / 20 | 6 / 16 | 4 / 16 |
| Port d'amarrage | sas arrière (axe −z) | sas dorsal (+y) | moyeu avant (+z) et arrière (−z) |
| Train (`lands`) | tricycle + patins de ventre | quatre pieds | aucun |
| Vole dans l'air (`flies`) | oui | oui (pas `isPlane`) | non (toujours « rocket ») |
| Bouclier thermique | ventre et nez, **1 950 K** | tout le ventre, **2 300 K** | aucun |
| Coque | 1 150 K | 1 000 K | 700 K |
| Pression d'écrasement (`pMax`) | 150 bar | 140 bar | 3 bar |
| **Limite structurale (`gMax`)** | **9 g** | **6 g** | **1,5 g** |
| Aile | 91 m², allongement 2, finesse ≈ 6 en plané | 304 m², allongement 1 | aucune |
| Particularités | — | panneau « descent » | anneau de 30 m (max 10 tr/min ; 1 g ≈ 5,5 tr/min) |

Train (`src/gear.ts`) : Ranger — hauteur 1,8 m, roue avant directrice (z 6,5 m), deux principales freinées (x ±4 m),
ζ 0,6, μ 0,8, freinage 0,45 ; patins de ventre quand `gearExt < 1`. Lander — pas de jambes : il
repose sur les quatre blocs plats des coins de sa coque (±6,1 ; −0,15 ; 4,6 et −3,6 m), course 0,5 m, hauteur 0, basculement à 56°
(jusqu'au 29 déc. 2026, des jambes de 6 m que rien ne dessinait : posé, il flottait à 6 m du sol ;
`tests/craft-on-ground.test.ts` vérifie que chaque appareil posé touche le sol). Sortie ou rentrée : **8 s**. Sous un autopilote, le train se
manœuvre seul (G est refusé) : en approche, en atterrissage ou en rentrée, sorti sous 600 m ; au **décollage** (`takeoff`, la
mise en orbite depuis le sol), rentré dès 15 m au-dessus du sol (depuis le 4 déc. 2026 ; avant, la règle de l'atterrissage le
laissait sorti jusqu'à 600 m — `tests/takeoff-flight.test.ts`). **L'alarme** « GEAR UP · TOO LOW » (`game/gear-warn.ts`) : train rentré,
sous 152 m sol et 200 m/s, en descente (1 m/s au moins : un passage bas en palier ne la déclenche pas ; coupée par **Entrée**, elle ne resonne qu'à la descente suivante) ; il reste alors 36 s au Ranger et 25 s à la navette avant de toucher, en planant vers Edwards
(du 16 nov. au 31 déc. 2026, le seuil d'un avion de ligne, 98 m/s, la rendait muette pour eux — `tests/gear-warn.test.ts`).

Départ de la flotte (`src/fleet.ts` `fleetStart`) : l'Endurance en orbite circulaire à 800 km, 40° derrière l'ISS dans
son plan ; le Lander à 500 km, 25° devant ; le Ranger amarré au port avant de l'Endurance. L'ISS a deux ports
(IDA-2 Harmony avant, IDA-3 Harmony zénith).

### 1.0 La navette spatiale (étapes N2 à N6b, 25 déc. 2026 ; [plan](PLAN-NAVETTE-HELICOPTERES.md))

- **Montée** (`src/shuttle/ascent.ts` : poussées, masses, traînée, guidage, pur ; `src/shuttle/stack.ts` : ce que le réservoir et les boosters ajoutent en
  masse, en inertie, en forces ; `src/controller/ascent.ts` : le vol) : la poussée passe par le centre de masse, les tuyères braquent pour cela (12 à 18° entre
  le nez et la poussée, une fois les boosters partis). Premier étage : le profil de la trajectoire de référence de la NASA ; ensuite, un guidage qui vole la
  suite en avance toutes les 2 s et se corrige, aplatissement de la Terre compris. Extinction à 110 km sur une orbite « hauteur voulue × 60 km », réservoir largué 18 s
  après, puis `circularize`. Volé sans écran vers cinq orbites (230 à 550 km, 28,6 à 57°) : la hauteur demandée à 3 km près, 3,0 g et 30 kPa au plus, 1,1 à 2,4 %
  d'ergols restants. **Estimés** : la portance de la pile, le braquage maximal ; pas de vent dans les masses d'air au-dessus du jeu. **Les
  abandons** (`src/shuttle/aborts.ts`, `src/controller/aborts.ts`) : un, puis deux moteurs perdus ; la portée du vol plané après deux pannes est mesurée en
  vol, sur 25 essais vers dix pistes (`GLIDE`). **L'évacuation** : `src/shuttle/bailout.ts`, `src/controller/bailout.ts`. **La traversée** vise la
  piste la plus proche de sa route une fois la Terre tournée : Istres, Saragosse ou Morón vers le nord, Banjul ou Dakar plein est.

- **Aérodynamique** (`src/shuttle/aero.ts`, `VesselAero.model = "shuttle"`) : les mesures en soufflerie de la NASA (maquette 140A/B, Mach 0,35 à 10,
  domaine public), relevées page par page dans `scripts/shuttle/wind-tunnel.txt`, mises en tables par `scripts/build-shuttle-aero.ts`
  (`aero-data.ts`). Au-dessus de Mach 10, les coefficients ne changent plus. Les élevons et le volet de corps équilibrent le tangage à chaque pas ;
  le moment des gouvernes n'est pas compté dans les forces, il est donné au pilote comme autorité. Finesse : 1,08 à 40° en hypersonique, 1,9 à Mach 2,5,
  4,7 au mieux en subsonique. **Estimés, faute de mesure lue** : traînée du train (0,02), amortissements au-dessus de Mach 1, effet de l'aérofrein
  au-dessus de Mach 2, portance au-delà de l'incidence des essais (22° sous Mach 1,2, 29° sous Mach 3,5), effet de sol (images de Prandtl) ;
  la viscosité à très haute altitude (au-dessus de 80 km) n'est pas comptée.
- **Inerties** (NASA TP-1011) : 1,03, 7,82 et 8,02 millions de kg·m² en roulis, tangage et lacet, pour 83 t.
- **Gouvernes et parachute** (`src/shuttle/flight.ts`) : aérofrein à la vitesse de son vérin, volet de corps en rentrée, parachute
  `stowed → mortar → reefed → full → gone` (sorti sous 230 kt, seul sous 195 kt, largué à 60 kt).
- **Rentrée** (`src/shuttle/entry-guidance.ts`, `entry-law.ts`), sur la Terre : les équations du vrai guidage (NASA TM-81093) — un profil de
  traînée contre la vitesse (température, plané d'équilibre, traînée constante, transition) dont l'intégrale est la distance restante ;
  l'inclinaison suit la traînée, son côté change au-delà d'un écart de cap ; un cycle de 1,92 s, sur le fil principal. L'incidence suit la
  vitesse. La désorbitation (`planShuttleDeorbit`, dans le worker) vole le profil nominal jusqu'à la zone terminale : 1,5° de pente à 122 km,
  périapside à 20 km au plus. Toutes les 10 s, le worker prédit la suite pour la carte et le tableau. Non repris : la modulation de l'incidence.
  Ailleurs que sur la Terre, elle vole les lois du Ranger.
- **Guidage terminal** (`src/shuttle/taem.ts`) : acquisition, cône d'alignement, finale à 20°, puis `landingProfile` avec `SHUTTLE_LANDING`. Quatre chemins
  (deux côtés, avec ou sans un tour de plus) ; il prend celui que l'énergie permet, entre le meilleur plané et l'aérofrein sorti en grand. Trop
  d'énergie pour un chemin, pas assez pour le suivant : un **virage en S**. Plus assez pour aucun tour : tout droit dans l'axe, 28° de pente, aérofrein sorti.
  Grille de 224 départs (vent, écarts) : 219 posés ; les cinq autres sont partis trop court.
- **Piste éclairée** (`src/shuttle/runway-lights.ts`, pur ; `src/controller/shuttlerunway.ts`), aux chiffres de la fiche NASA « Landing the Space Shuttle Orbiter at
  KSC » : huit projecteurs au xénon en deux groupes, au bout qui reste derrière la navette ; PAPI à 2 286 et 1 981 m avant le seuil ; barre de 24 lampes
  rouges à 671 m après, trois blanches 152 m plus près. Pour toute piste d'au moins 2 400 m sur 40 où la navette descend : Kennedy, Edwards, les pistes d'abandon.
  Le bout est choisi par la route, puis gardé au sol. Places hors des chiffres de la fiche (écart au bord, côté gauche, hauteurs) : estimées.
- **Finale au HUD et sur la carte** (`src/controller/lowthrust.ts` `finalShape`) : ses propres pentes (`shuttleProfile`), en automatique comme à la main ; les repères de la
  carte d'approche (PU, TD…), tracés pour le Ranger, ne lui sont pas montrés.
- **Annonces** (`src/game/callouts.ts`) : son enveloppe de descente, 1,4 fois le plus grand taux de huit atterrissages automatiques. Indicatif radio : Atlantis.
- **Effets de l'atterrissage** (`src/shuttle/effects.ts`) : fumée des pneus à la mise en rotation, tourbillons aux bouts d'ailes en air humide, eau soulevée
  sur piste mouillée, souffle des APU au pied de la dérive sous 30 m/s.
- **Commandes propres** (`src/controller/shuttle.ts`) : portes de soute et parachute, les mêmes pour la roue, la touche **P**, `__bh` et TARS.
- **Propulsion** (`src/shuttle/propulsion.ts`, `rcs-data.ts`, pur ; `src/controller/shuttleprop.ts`), avec le moteur « équipage » (le moteur « cinéma » garde
  sa poussée de fiction) : forces, places et tables de choix des 44 propulseurs relevées dans NASA CR (NTRS 19790003966) ; une commande allume ses jets, et
  ce qu'ils font tourner de trop est arrêté par ceux de rotation ; ce qu'ils poussent de trop reste. Écart aux tables de la NASA : au plus 0,5 %. OMS :
  2 × 26,7 kN, Isp 313 s, tout ou rien. Réservoirs : 5 666 kg par nacelle OMS, 1 083 kg par module RCS ; débit de chaque jet pris là où ses vannes mènent ; hélium
  fermé, 22 % du réservoir sortent encore. Visée d'une poussée : la poussée sur la direction, pas le nez (`pilot.ts` `aim`).
- **Attitude en l'air** : les élevons (et la dérive sous Mach 3,5) d'abord, les propulseurs arrière pour le reste : roulis jusqu'à 10 lb/ft², tangage
  jusqu'à 40, lacet jusqu'à Mach 1, 4 par côté au plus. Seuils : 0,2°/s et 0,5° de lacet. En automatique, le roulis se fait autour de la
  trajectoire et n'accélère pas plus que le lacet ne peut suivre : sinon, à Mach 3,5, le dérapage gagnait et la navette se brisait. Consommation d'un retour, de l'orbite à l'arrêt : 1 540 et 1 560 kg des
  2 165 kg arrière en automatique, 1 720 à la main (`tests/shuttle-return.test.ts` ; non comparée à celle d'un vol réel). **Simplifié** : gains fixes (LO GAIN vole comme AUTO), pas de couplage aileron-lacet.
- **Mesuré par les tests** : 24 désorbitations de 250 à 440 km (deux pistes) toutes amenées à la zone terminale (90 à 97 km) ; quatre
  retours complets de l'orbite à l'arrêt (deux automatiques et un à la main en simulation, un dans le jeu) ; six planés (cinq à Edwards, un au KSC), toucher entre 0,5 et 1,6 m/s, à moins de 15 m de l'axe, moins de 2,5 g.
- **Poste de pilotage** (`src/shuttle/deck.ts`, `deckgame.ts`, `du/`) : 872 commandes, 11 écrans, la visée tête haute. Reliés au jeu : train, parachute,
  aérofrein, modes AUTO et CSS, portes de soute, alarme générale, éclairage, écrans et claviers, vannes, armement des OMS, pilote orbital, jets de lacet,
  les systèmes et, depuis N30 à N32 (27 déc. 2026), la navigation, les radios, les leviers et les lampes (`shuttleWired` : **868 sur 872**). Les quatre autres
  ouvrent des réservoirs OMS supplémentaires que cette navette n'emporte pas ; l'infobulle le dit. Les positions gravées restent en anglais, comme sur les panneaux.
- **Navigation** (`src/shuttle/navigation.ts`, pur) : l'écart entre la position crue et la vraie, en mètres ; TACAN sous 145 000 ft, altitude anémométrique
  sous Mach 2,5, MLS à 15° de l'axe, 20 NM et 20 000 ft au plus. Le guidage terminal vole sur la position **crue**. **Simplifié** : toute piste du jeu où elle se pose
  est supposée équipée ; aucune centrale ne tombe en panne toute seule.
- **Radios** (`src/shuttle/radios.ts`, pur) : antennes par quadrant, relais ou sol, silence dans le plasma ; antenne Ku radar ou voix, coupée pour de bon par ses
  pyrotechniques. **Simplifié** : pas de zone sans relais satellite.
- **Lampes** (`src/shuttle/decklights.ts`, pur ; `ship.wgsl` `deckLamps`, `deckLegend`).
- **Systèmes** (`src/shuttle/systems.ts`, pur ; `src/controller/orbiter.ts`), aux chiffres du *Shuttle Crew Operations Manual* :
  - Électricité : trois piles de 12 kW au plus, 33,5 V moins 0,5 V par kW ; trois bus principaux couplables, trois alternatifs ; 14 kW en orbite, 16 à 21 en montée
    selon ce qui est allumé ; cinq paires de réservoirs (1 770 kg d'oxygène, 208 kg d'hydrogène), deux semaines. Les écrans, les pompes et les ventilateurs
    meurent avec leur bus ; sans aucun bus, plus de propulseurs.
  - Hydraulique : 147 kg d'hydrazine et 64 kg d'eau par APU, 103 % ou 113 % de vitesse, coupure à 129 % ; circuit bon au-dessus de 2 400 psi.
  - Chaleur : radiateurs 17,9 kW soute ouverte ; évaporateur 8,8 kW, plus 34 en forte charge, au-dessus de 30,5 km ; ammoniac 33 kW sous 36,5 km.
  - Cabine : 14,7 psi dont 3,2 d'oxygène, deux régulateurs de 34 kg/h.
  - Calculateurs (`src/shuttle/computers.ts`, pur, d'après le manuel de formation TD0292 de la NASA) : quatre primaires et un secours ; quatre chaînes, chacune une
    rampe de propulseurs de chaque module (`shuttleprop.ts` `live`) ; vote à trois au moins, matrice 5 × 5, croix et « POLL FAIL » sur un écran sans calculateur ; secours
    engagé par le manche si sa sortie est sur BACKUP ; les baies 1, 2 et 3 portent les calculateurs 1 et 4, 2 et 5, 3. Sans calculateur : aucune gouverne, aucun
    propulseur, les moteurs principaux restent à leur régime. **Simplifié** : les verniers suivent la troisième chaîne ; le secours garde le guidage et l'atterrissage
    automatiques ; un chargement dure 40 s ; les largages se font aussi sans calculateur ; une chaîne perdue ne touche ni les moteurs principaux ni les vannes.
  - Moteurs principaux : un moteur s'arrête si ses deux contrôleurs, ses deux vannes d'hélium ou une de ses prévannes sont coupés.
  - **Simplifié ou estimé** : les constantes de temps thermiques, le débit d'une fuite, l'autorité des gouvernes à deux et à un circuit, le bus de chaque pompe ;
    un réchauffeur garde sa pièce chaude ou non ; la température des ergols et la sortie du train aux pyrotechniques ne sont pas simulées.
    Chaque moteur principal a son circuit hydraulique (haut 1, gauche 2, droit 3) : sans lui, ou sa vanne d'isolement fermée, sa puissance reste
    où elle était (`ascent.ts` `lockUps`, `A.held`) ; dans le jeu elle se libère si le circuit revient.
- **Pas de tir** (`src/launch/`, réutilisable pour d'autres lanceurs ; `src/controller/launchpad.ts`) : 39A et 39B aux cotes de la NASA, le sol pris au
  lidar. `layout.ts` tient les places et la butte, `parts.ts` les pièces et leurs articulations, `sites.ts` les lieux, `sequence.ts` le compte (`SHUTTLE_COUNT`)
  et la durée de chaque mouvement (`PAD_TIMES`) ; `scripts/build-launch-pad.ts` fabrique les maillages. Sur ses plots, l'origine de l'orbiteur est à 33,9 m
  au-dessus de la plate-forme, 47,96 m au-dessus de la mer. Un appareil quitté sur le pas y reste. **Simplifié** : les tours ne sont pas des obstacles, le sol
  autour n'est pas éclairé par les projecteurs, le pas ne fait pas encore de bruit.
- **La fenêtre de tir vers l'ISS** (N15, 26 déc. 2026) : `launch/window.ts` (les passages du pas dans le plan de la station, vers le nord-est, sur six jours ; le premier où
  elle est de 5 à 150° devant), `controller/launchpad.ts` (`padWindow`, `windowStep`), `controller/ascent.ts` `stationPlane` (son plan, et l'altitude pour la rattraper en neuf tours
  environ). Écart au plan mesuré après l'extinction : 0,05°. **Le rendez-vous** (`system/iss-plan.ts`) : un transfert d'un demi-tour dans le plan de l'appareil,
  la correction de plan à part, un quart de tour avant l'arrivée ; l'attente suivie sur l'orbite réellement volée (`mean-orbit.ts`). Pour tous les vaisseaux.
  **Les propulseurs arrière sur les réservoirs orbitaux** (`controller/orbiter.ts` `interconnect`) : le mécanicien de bord ouvre les vannes en orbite tant qu'il
  reste 170 m/s pour rentrer, et les referme avant la désorbitation. **Simplifié** : pas de report météo, pas de fenêtre vers le sud-est.
- **L'amarrage à l'ISS** (N12, 26 déc. 2026) : `shuttle/rendezvous.ts` (l'approche de la NASA : 183 m dessous, un tour complet, le quart de tour à deux
  fois l'allure de l'orbite, l'axe), `controller/docking.ts` `shuttleRendezvous`, `docking-guidance.ts` (3 cm/s au contact, contre 8 pour les autres). Son port
  [0 ; 4,72 ; 8,9] regarde le haut de la soute. Propulseurs par impulsions, 0,3° de jeu en attitude, LOW Z sous 76 m : ≈ 720 kg dépensés depuis 420 m. Rien ne
  s'accroche soute fermée, et la soute ne se ferme pas amarrée. Le roulis du contact est gardé par les crochets (corrigé pour tout port porté sur le dos : la
  navette, le Lander). Page SPEC 33 `shuttle/du/relnav.ts`, projecteurs `shuttle/baylights.ts`, anneau de la maison (`shuttle/ods-ring`, sort en 25 s).
  **Simplifié** : pas de soufflage réel des jets sur la station, ni d'amortissement de l'anneau après la capture (crochets immédiats).
- **Ce qu'on voit et entend** (N13, 26 déc. 2026) : à la rentrée, le nez et les bords d'attaque rougeoient (≈ 1 750 K), le ventre à peine, l'onde de choc colle aux
  tuiles. On entend le bras, la soute, les APU (une minute encore après l'arrêt des roues), le train, le parachute, les verrous.
- **Le bras et Hubble** (N11, 26 déc. 2026) : `shuttle/arm.ts` (six articulations aux cotes du manuel d'équipage : 6,24 m, 6,25 m, 0,87 m, 1,85 m ;
  sa cinématique inverse exacte), `shuttle/armdrive.ts` (alimentation, freins, mâts, berceaux, collet, verrous, séquences), `shuttle/payload.ts` (Hubble,
  son berceau, ce que le bras ne doit pas toucher), `controller/arm.ts` (le vol). Vitesses du manuel, le tiers en charge. Il garde 12 cm avec la cabine, les
  portes, la dérive, les moteurs et les panneaux solaires de Hubble. Hubble lâché suit sa propre orbite ; tenu ou posé, ses 11 110 kg et ses inerties
  sont dans le vol. **Simplifié** : bras rigide (le vrai oscille de quelques centimètres), pas de choc si l'on pousse la navette dans Hubble, pas de réchauffeurs ni de largage
  d'urgence.
- **Les pages SPEC 94 et 169, « OPR CMD »** (N34, 27 déc. 2026 ; `shuttle/du/rms.ts`, d'après le manuel d'équipage 2.22 et la PDRS Operations Checklist) : la
  main du bras lue comme l'équipage la lit, X, Y, Z en pouces dans les axes de l'orbiteur, puis tangage, lacet, roulis. Un point d'arrivée tapé (`ITEM 18 -1200`,
  jusqu'à 23), vérifié (`ITEM 25`), puis « AU POINT TAPÉ » (carte, roue, sélecteur OPR CMD du panneau A8, `__bh.game.arm([…])`, TARS). Les angles sont ceux
  de la NASA, à un degré et demi près sur quatre positions publiées. **Limite** : l'épaule du modèle est debout, la vraie penche de 19,5° vers l'extérieur ; loin
  du repos, les positions en pouces ne sont donc pas toutes celles des tables de la NASA.
- **Les centrales inertielles et les viseurs d'étoiles** (N34 ; `shuttle/alignment.ts`, `controller/startrack.ts`, `shuttle/du/align.ts` : SPEC 21 et 22, manuel
  2.13) : trois centrales qui dérivent chacune à leur façon (0,012 à 0,02° par heure, **estimé**), les cent étoiles les plus brillantes du ciel du jeu, un champ
  de 10°, un obturateur devant le Soleil (30°), la Lune et la Terre (12°), une table de trois étoiles d'une heure au plus. Deux étoiles à plus de 35° l'une de
  l'autre recalent les centrales choisies à 0,006°. Au-delà de 1,4° d'écart, les viseurs ne trouvent plus rien : l'ordre commence alors au viseur de l'équipage.
  La dérive des centrales grossit celle de la position. **Simplifié** : pas de recalage d'une centrale sur une autre, pas de calibrage du viseur COAS.

### 1.1 Moteur et ergols

| Réglage | Valeurs | Défaut | Scènes du jeu (Terre, Système solaire) |
|---|---|---|---|
| `engine` | `"cinema"` (poussée fixe, pas de réservoir) ou `"crew"` | `"cinema"` | `"crew"`, `crewG: 2` |
| `thrust` | c²/M | 0,02 | — |
| `crewG` | g | 1 | 2 |
| `exhaust` (vitesse d'éjection) | c | 0,1 | — |
| `massRatio` (m₀/m_sec) | | 20 | — |
| `spaceInfinitePropellant` | booléen | false | — |

- Accélération maximale (`thrustMax`, `controller/plan.ts`) = poussée du réglage × `accel` × masse pleine × facteur de
  pression × facteur des pannes ÷ **masse de l'assemblage amarré** ; **plafonnée à 0,85 × gMax** avec le moteur Crew ;
  0 réservoir vide.
- Facteur de pression : `max(0, 1 − (1 − slThrust)·p/101 325)` (l'Isp baisse d'autant ; en l'air une même poussée coûte
  plus).
- Ergols : fusée relativiste — budget de rapidité `vₑ ln R₀`, chaque poussée dépense `∫a dτ`, `m/m₀ = e^{−w/vₑ}`.
  Modèle de réservoir commun à la scène, dépense propre à chaque appareil (`fleet.spent[id]`, `camera.spent` en c).
- **Calcul**, aux défauts (vₑ 0,1 c, R₀ 20, Crew 2 g) : Ranger 2 t à sec / 38 t d'ergols, 2 g dans le vide (rapport
  poussée/poids au sol terrestre ≈ 1,8) ; Lander 1,5 g (≈ 1,28) ; Endurance 0,24 g (≈ 0,1 : ne tient nulle part en
  stationnaire au-dessus de 0,24 g). Δv disponible ≈ 0,29 c : **les ergols ne limitent pas un vol dans le Système
  solaire** ; l'accélération monte jusqu'à 20× en vidant le réservoir, jusqu'au plafond.

### 1.2 Rotation et RCS

- Réglages : `turnRate` 43°/s, `turnAccel` 92°/s², `rcsFraction` 0,08 de la poussée principale.
- Par appareil, chaque image : couple `agility·m·rg²·turnAccel` divisé par l'inertie du moment ; un assemblage amarré
  tourne moins vite. **Calcul** : Ranger 92°/s² et 43°/s, Lander ≈ 51°/s², Endurance ≈ 18°/s² et ≈ 27°/s.
- La physique ne fait pas tirer chaque tuyère : le RCS est une force (une fraction de la poussée) ; les tuyères ne
  servent qu'au dessin.

---

## 2. La physique

### 2.1 Le vaisseau est la caméra

L'état de l'appareil piloté est **la pose de la caméra dans `Settings`** (`src/camera.ts` : `setHolePose`,
`setHomePose`) : position du centre de l'appareil, orientation de la caméra, 3-vitesse. Les axes du vaisseau s'en
déduisent par la monture (`shipToCamera(mount, lookYaw, lookPitch)`). Une monture ne change que l'œil et la visée,
jamais la trajectoire. Lire l'attitude par `camera.attitudeNow()`, pas par `settings.yaw/pitch` (angles de caméra).
Le spectateur (`__bh.spectate(true)`) fait tourner un second contrôleur : le vaisseau continue avec ses maintiens.

### 2.2 Trois régions, trois intégrateurs

| Région | Quand | Intégrateur | Gravité |
|---|---|---|---|
| **Repère du trou (Kerr)** | près de Gargantua | Dormand–Prince 5(4) adaptatif en temps propre (tol. 1e-8, ≤ 20 000 pas par appel) ; poussée en impulsion après chaque pas | métrique de Kerr exacte + champs faibles de l'étoile et des planètes (frondes) |
| **Repère d'une planète de Gargantua** (Miller, Mann, Edmunds) | sous 0,5 rayon de Hill (sortie à 0,6) ou posé | `stepLocal` : repère au repos de la planète, marée et Coriolis de Gargantua linéarisées, traînée exponentielle, contact ponctuel | planète exacte + primaire linéarisée |
| **Gorge du trou de ver** (métrique Dneg) | dans la sphère de recollement, et à 12 rayons de gorge de la bouche de notre côté | géodésiques droites, la poussée change γβ | aucune de la gorge ; Soleil et planètes de notre côté |
| **Repère de notre Système solaire** (« home », cartésien, origine à notre bouche) | ailleurs de notre côté | **Yoshida d'ordre 4** dans le vide à plus de 100 km de tout sol ; **saute-mouton** dans l'air ou sous 100 km ; **sur rails** en croisière stable ; vitesse bornée à 0,999 c | n corps newtoniens des éphémérides, termes zonaux J2–J4 ; traînée de la thermosphère |

Pas du repère home (`motion.ts` `stepOf`) : vide `0,025·tDyn` ; air `0,01·tDyn` ; près d'un sol solide ≈ 0,1 s ;
avec aérodynamique ≤ `0,05/aAir` ; **train à moins de 12 m du sol : 4 ms**. Budget de sous-pas par image :
`round(400 × clamp(dt·60, 1, 6))` ; épuisé, l'horloge du vaisseau prend du retard et la scène la suit.

La carte et les plans (`predictOurs`, `src/system/our-predict.ts`) prennent le même schéma, pas `0,02·tDyn`. Pour tous, le pas est plus court
en passant vite près d'un astre (`2,5·r/v`), et au-delà de 0,05 jour par pas le trajet se calcule autour du Soleil (`src/system/cruise.ts`) : le repère home suit Saturne, que ses lunes
secouent (Titan : 1,3 m/s), et des pas de plusieurs jours liraient cette secousse au hasard.

Rails : moteur coupé, orbite stable (liée, périgée > 1,01 R + haut de l'air, apogée < 0,25 SOI), image > 2 % de
période → l'état est celui de **l'orbite moyenne avec la dérive séculaire de J2** (≈ 10 m par tour en orbite basse ;
pas un Kepler exact).

Au sol ou sur un pont, l'appareil est porté en coordonnées liées au corps (`camera.ourLanded = { body, q, h?, deck? }`) ;
il décolle quand la poussée verticale dépasse `g·dt·1,001`, roule quand la poussée le long du sol dépasse 2 % de g.

### 2.3 Unités

- 1 M = **1,476625e11 m** (`M_METRES`) = **492,5490947 s** (`M_SECONDS`) ; vitesses en c (299 792 458 m/s) ;
  accélérations en c²/M. Les scènes du Système solaire imposent `massSolar = 1e8`.
- `__bh.game.*` : km, degrés, m/s ; `status()` en km et m/s ; `camera.spent` en c (× `C_MPS` → m/s).
- Précision float64 dans le repère home : ≈ 3 cm près de la Terre.

### 2.4 Sphères d'influence

`referenceBody(X, t)` = la plus petite SOI contenant le point, `r_SOI = a·(m/M_parent)^0,4` (le Soleil : tout). Elle
sert de référence aux directions prograde/radiale/normale, à `status()`, à l'air, au sol. L'air d'une géante compte sous
1,5 × le haut de son air. Côté Gargantua : sphères de Hill. Les autopilotes et `status()` changent de référence d'un
coup à la frontière d'une SOI.

### 2.5 Temps, dilatation, accélération

- `sim.time` [M] (temps-coordonnée, multiplié par `timeSpeed` [M/s]) et `sim.play` [s] (flammes, vagues). En pause
  (`animate = false`) aucun ne bouge et `flyShip` rend la main aussitôt. L'horloge de la scène suit l'horloge du
  vaisseau quand il est piloté.
- Temps propre : intégrateur de Kerr près du trou ; `dt·√(1−v²)` dans le repère home (relativité restreinte seule :
  pas de décalage gravitationnel solaire) ; `dt` posé. « τ/t » affiché = α/γ près du trou, 1/γ ailleurs.
- `warpFactor = timeSpeed × secondsPerM` ; `__bh.game.warp(x)` prend un facteur, **`camera.requestWarp(speed)` prend
  des M/s**.
- **Plafonds recalculés à chaque image** (le minimum ; le souhait du pilote mémorisé et rendu ensuite) :
  1. rails (`plan.ts` `railsLimit`) : un tour de l'orbite la plus serrée en ≥ 0,6·2π·tDyn ; près d'un sol, une image
     couvre ≤ ⅙ de la hauteur ; sous `land` en descente `0,04·h/|vv|` ; moteur allumé 5 000 M/s (Crew) ; approche d'une
     sphère de Hill ou du trou de ver : ≤ ⅓ de l'écart par image ;
  2. **dans l'air : ×4** (`AIR_WARP`, message « In the air: the time warp held at ×4 ») ;
  3. les plafonds des autopilotes (§4.4).
- Une touche d'accélération n'est **refusée** que si un autopilote ou un nœud tient l'accélération sous `autoWarp`
  (« Warp managed by the hub… ») ; sinon elle est acceptée puis plafonnée sans rien dire.

### 2.6 De la poussée au mouvement

`pilotInput` (clavier, manette, HOTAS) → `FlightComputer.step` (`src/pilot.ts`) → une rotation appliquée à la caméra
et une accélération propre (moteur selon le nez × `engineNow × thrust`, plus le RCS) → `fall()` l'intègre → dépense
`w = |acc|·Δτ`. `engineNow` suit la manette avec τ = `spool` (moteur Crew seulement ; Cinema répond aussitôt).

---

### 2.7 Se poser sur l'eau et en repartir (30 déc. 2026, [plan](PLAN-CE-QUI-FLOTTE.md), `controller/afloat.ts`)

Sur la mer de la Terre et sur les eaux d'Edmunds, le Ranger et le Lander flottent, coque étanche, aussi longtemps qu'on veut : ils s'enfoncent d'une soixantaine de centimètres, montent, descendent et penchent avec
les vagues dessinées, dérivent avec le vent. En eau trop peu profonde, ils reposent sur le fond comme sur le sol.

| Limite au contact | Ranger | Lander |
|---|---|---|
| Descente | 6 m/s | 6 m/s |
| Vitesse sur l'eau | 125 m/s | 50 m/s |
| Inclinaison | 17° | 20° |
| Nez, au-dessus de 25 m/s | jamais sous l'horizon | pareil |

- **Se poser, Ranger en mode avion** : train rentré, 105 à 112 m/s, 5 m/s de descente, 3 sous 45 m, 1,2 sous 15 m jusqu'à l'eau ; puis manette fermée. Tant qu'elle l'est, il reste sur l'eau : il ne rebondit pas.
- **Repartir** : le Lander monte sur sa poussée. Le Ranger, en mode avion, pousse à plat, déjauge et décolle de lui-même quand ses ailes portent, comme un hydravion ; le pilote automatique « décollage » le fait seul (essai : en moins de 30 s).
- Plus fort que ces limites, l'appareil se brise (sauf « Dégâts » coupés). Ces limites sont des choix de jeu.
- Éprouvé par `tests/craft-afloat.test.ts` : flottaison et départ sur les deux mondes, l'approche volée au manche sur la Terre, puis dans la vraie page (e2e `ditching`, 30 déc. 2026 : 1,1 m/s de descente, 112 m/s). Sur Miller, l'appareil suit toujours les vagues géantes sans pencher.

## 3. Les commandes

### 3.1 Entrer en vol

`settings.ship = true` → `setPilot(true)` : gravité, `motion = "geodesic"`, **maintien et autopilote coupés, manette 0,
rotations 0, plan effacé**. Chaque placement de `__bh.game` appelle `setPilot(true)` puis `newFlight()` (réservoirs
pleins, états d'entrée, d'amarrage et d'accélération effacés) ; `pilot.newFlight()` garde SAS, alignement de roulis et
précision. F1–F4 : vaisseau, à pied, caméra libre, photo.

### 3.2 Clavier (par code physique ; AZERTY entre parenthèses)

| Action | Touche |
|---|---|
| Tangage **piqué** / cabré | W / S (Z / S) — W pique, à la KSP |
| Lacet | A / D (Q / D) |
| Roulis | Q / E (A / E) |
| RCS bas / haut, gauche / droite, avant / arrière | I / K, J / L, H / N |
| Manette + / − (maintenue, en débit) | Maj ou ↑ / Alt ou ↓ |
| Plein gaz / coupé | Z / X (W / X) |
| Récupération (arrêter la rotation, stationnaire au-dessus d'un sol, prograde en orbite) | ⇧X |
| Précision (rotations et RCS ×0,25, manette 0,15/s) | Verr. Maj |
| SAS · alignement de roulis | T · R |
| Maintiens : prograde, rétro, radial+, radial−, normal, anti-normal, cible | 1…7 (& é " ' ( - è) |
| Autopilotes : stationnaire, circulariser, approche, orbite, atterrir, décoller, amarrer | 8, 9, 0, ⇧0, **F7**, U, B |
| Maintien de station · mode RCS translation | ⇧8 · ⇧9 |
| Entrée et atterrissage | **⇧G** |
| Train | G |
| Anneau de l'Endurance −1/+1 tr/min | ⇧[ / ⇧] |
| Appareil précédent / suivant | [ / ] |
| Mode de vol dans l'air (rocket ↔ plane ↔ sf) · antigravité | F · ⇧F |
| Volets (navette : parachute de freinage) · aérofrein | P · ⇧P |
| Autopilote assisté (le pilote suit la consigne) | **⇧F4** |
| **Tout relâcher** (mission, maintien, autopilote) | **Retour arrière** (Échap ouvre le menu pause) |
| Scanner (depuis le 18 déc. 2026, PLAN-SCANNER-AAA) : appui court, une onde ; deux appuis, le scan tenu ; maintenu, la roue des modes. En mode **espace** : l'orbite volée autour du corps (la même conique que le HUD, sa partie cachée par le corps atténuée), le prograde, la sphère d'influence d'un corps qu'on approche, et près de Gargantua les anneaux de l'ombre, de l'ISCO, de 10 M et 20 M. Il ne touche à rien du vol ; Retour arrière l'éteint | ⇧@ (la touche à gauche du 1 sur un Mac) |
| Pause · échelle d'accélération · temps réel | Espace · , . · / |

La manette au clavier est un **débit** (0,6/s, 0,15/s en précision), appliqué seulement si aucun autopilote ne vole (ou
en assisté). Les réglages de manette de l'interface (levier tactile, hub) **terminent** l'autopilote. Une manette HOTAS
est absolue mais « reprise » comme un fader : elle ne prend la main qu'en croisant la valeur courante. Les touches sont
ignorées dans la vue extérieure libre, la vue cabine, et avec un spectateur.

Manette de jeu (`src/input/spacepad.ts`) : stick gauche tangage et lacet, LB/RB roulis, RT/LT manette (en mode RCS, clic du stick
gauche : translation), A SAS, croix ▲ prograde, ▼ rétrograde, ◀ vers la cible, ▶ radial puis normal ; appui bref ou long : B acquitter / arrêter la
rotation, X s'amarrer / tenir sa place, Y cible suivante / la roue, View vue suivante / la carte, Menu la pause / le plan de mission.

### 3.3 Loi de rotation

Commande en vitesse avec SAS (stick lâché : vitesse 0) ; SAS coupé : le stick est une accélération angulaire, la
vitesse est gardée. Accélération par axe limitée par `couple/inertie` (+ gouvernes dans l'air). Pointage d'un maintien
ou d'un autopilote : vitesse `min(turnRate, √(2·0,7·turnAccel·θ), 3θ)`. Près du trou, axes transportés de Fermi–Walker
le long de la géodésique (`gyroscopes`). Attitude « sur rails » (posée cinématiquement) quand une image dure plus de
20 s de temps du vaisseau sous autopilote.

### 3.4 Modes de vol dans l'air

`settings.flightMode` : `"rocket"`, `"plane"` (défaut), `"sf"` ; ne s'applique qu'aux appareils `flies` (Ranger,
Lander). Changer d'appareil met `flightMode = isPlane(id) ? "plane" : "rocket"` (le Lander passe en `rocket`). Chaque appareil garde son
train, ses volets, ses freins, son aérofrein et son STOVL pendant qu'un autre vole (`fleet.config`, depuis le 13 nov. 2026 — audit FX-14 :
avant, le Ranger arrivait en orbite avec le train et les volets du F-35, et le F-35 retrouvé sur sa piste avait le train rentré) ; un appareil
jamais piloté a son train décidé par sa hauteur.

| Mode | Comportement | Condition |
|---|---|---|
| rocket | comme dans l'espace | toujours |
| plane | le stick demande des vitesses (tangage 20°/s, lacet 8°/s, roulis 70°/s) ; lâché, pente et inclinaison tenues, décrochage évité, incidence tenue au-dessus de Mach 4 | `q > 300 Pa`, sans maintien ni autopilote |
| sf | « ordinateur de vol » : manette = vitesse, tangage = pente, lacet = cap, roulis = glissade ; poussée dans toutes les directions ; sous 80 m descente ≤ max(0,8 ; 0,25·h) m/s ; avec ⇧F l'antigravité ne coûte rien | sans maintien ni autopilote |

### 3.5 Niveaux d'assistance

`settings.spaceAssist` : `manual` (loi directe, sans SAS), `realistic` (défaut : SAS du pilote), `assisted` (SAS forcé,
dérive tenue à 1 km d'un appareil), `beginner` (comme assisté, vitesses ×0,5, 2 km). Indépendamment, `pilot.assist`
(⇧F4) transforme chaque autopilote en consigne (`pilot.director`) que le pilote suit.

---

## 4. Maintiens et autopilotes

### 4.1 La mécanique commune

- Deux énumérations du `FlightComputer` : `Hold` = `none | prograde | retrograde | radialOut | radialIn | normal |
  antinormal | target | antiTarget | maneuver` ; `Auto` = `none | hover | circularize | approach | orbit | node |
  transfer | land | takeoff | dock | entry | burns | keep`.
- **`setHold(h)` et `setAuto(a)` basculent** : la valeur courante redonne `none`. Enclencher un maintien coupe
  l'autopilote et inversement (sauf en assisté). **Couper un autopilote met la manette à 0.** Pour enclencher à coup
  sûr : `pilot.auto = "none"; pilot.setAuto(x)`.
- Une seule branche commande à chaque pas, par priorité : sf → `entry`/`burns` (attitude imposée, poussée en rampe
  cos 6° → cos 2°) → `node` → **`dock` et `keep` au RCS seul** → poussée vectorisée (stationnaire bas, atterrissage
  lent) → boucle de vitesse (`T = 1,2·tauRate`, anticipation de la gravité et de la traînée) → maintien.
- Le stick pendant un autopilote non assisté : la manette et le RCS du pilote sont ignorés ; une rotation non nulle
  saute le pointage pour cette image.
- **Un toucher termine tous les autopilotes sauf le décollage.** En pause, rien ne vole.
- Un maintien ne se « termine » jamais ; il est jugé aligné à moins de 5° (école, missions, défis).

### 4.2 Les autopilotes

| Auto | Touche | Univers | Se termine → devient | Refus / abandon (message du pilote) |
|---|---|---|---|---|
| hover (« Hold position ») | 8 | les deux | jamais (un toucher le termine) | — |
| circularize | 9 | notre côté : un nœud à l'apside puis un ajustement ; trou : cercle de Kerr ; **dans la sphère d'un monde de Gargantua** (Miller, Mann, Edmunds) : un cercle autour de lui, à la distance où il est engagé, dans son repère (`controller/planet.ts` `localCircWant`, depuis le 11 nov. 2026) | notre côté : **devient `node`**, puis ajustement fini (< 0,2 m/s) → none ; trou : jamais ; monde : sur le cercle (distance à 1 %, vitesse à 0,2 %) → none, « In orbit around … » | « only around the black hole » ; « inside the photon orbit » |
| approach | 0 | les deux | arrivée → `orbit` (corps massif) ou `hover` | « select a body (Tab) » ; « Landed on … » |
| orbit | ⇧0 | les deux | jamais (tient la hauteur où il a été enclenché) ; **cible point de Lagrange : l'orbite Halo** (L1–L3) ou la boucle de libration (L4/L5) — à moins de max(3,5 A_z, 40 000 km), calé sur la phase la plus proche (« Halo orbit · … »), sinon vol vers son point d'entrée (`lowthrust.ts`, `ourHalo`) | « select a body with a mass » |
| node | Exécuter (FC, hub) | les deux | dernier nœud → `then` (circularize, orbit, approach, dock) ou none | dans la gorge ; plan de l'autre univers |
| transfer | ordinateur de vol (O), près de Gargantua, onglets ORBITE et CIBLE : « Transfert à faible poussée », PLANIFIER puis VOLER LE TRANSFERT ; ou la roue, Autopilotes | trou seulement (moteur Crew) | → circularize / orbit / approach | pas de plan ; réservoir vide |
| land | F7 | les deux + mondes de Gargantua | toucher → none (« Landed on … ») | pas de sol ; appareil sans train ; poussée < 1,05 × poids |
| takeoff | U | les deux | orbite atteinte → circularize (les deux ; Gargantua : depuis le 11 nov. 2026 — départ vertical en poussée vectorée jusqu'à 200 m, montée au-dessus de l'air, puis CIRC à l'apogée de la montée) | comme land |
| dock | B | notre côté ; Endurance près du trou | capture → none ; au-delà de 3 km : rendez-vous planifié → `node` → `dock` | Δv ≥ 10 km/s ; cible hors de portée |
| keep (maintien de station) | ⇧8 | notre côté | jamais | au-delà de 5 km (abandon au-delà de 10 km) ; amarré : désamarre et recule de 30 m ; **cible point de Lagrange** : tient le point exact, refusé au-delà de max(3 rayons de Hill, 50 000 km) (« Station keeping: get closer to … first ») ; **cible JWST** : tient l'écart dans le repère du télescope, refusé au-delà de 10 km (« Station keeping: within 5 km of JWST ») (`stationkeep.ts`) |
| entry | ⇧G (`glideTo`) | les deux | plané → toucher → none ; Lander → `land` ; sans site, sous le Mach de passation → none | pas de bouclier (Endurance) ; ni air ni sol ; pas de site en orbite ; pas de désorbitation trouvée |
| burns | FC | mondes de Gargantua | poussées faites → none | loin du monde |

Détails utiles :
- **hover** : bas au-dessus d'un sol (gear < 20 km ; géante < 100 km) il tient un point lié au sol, poussée vectorisée,
  appareil à plat ; sinon au repos par rapport au corps de la SOI.
- **approach** (notre côté) : distance d'arrêt `max(3R, orbite basse)` ; vitesse de rapprochement
  `min(vmax, √(1,2·thr·reste))` ; accélération pour arriver en ~8 s.
- **land** (notre côté, `src/descent.ts`) : croisière (accélération ≤ ×1 000, temps réel ~25 s avant le freinage) →
  poussée d'orbite de descente si le périgée est à plus de 16 km du point → freinage → translation ≤ 25 m/s → porte à
  40 m → **toucher à 0,8 m/s** sur les 3 derniers mètres. Le freinage vertical ne demande jamais plus de 2 g (`AV_MAX`), même au moteur Cinéma. Désignateur de point d'atterrissage sous 5 km (le stick déplace
  le point). Mondes de Gargantua : descente `−max(min(√(2·0,5·(thr−g)·h), h/60 s, 0,02 c), 1,5 m/s)`.
- **takeoff** (notre côté) : sommet `R + max(18 H, 0,03 R, altKm)`, montée dans l'air (traînée < 30 % de la poussée,
  q ≤ 35 kPa), virage gravitationnel ; Ranger sur piste : roule, rotation à 110 m/s à 12° ; Lander posé : départ vertical
  sur sa poussée vectorée, à plat sur son cap, jusqu'à 200 m (`LIFT_TOP_M`, `camera.liftOff`), puis la loi de montée. Fini hors de l'air, à la
  hauteur, vitesse horizontale ≥ 99,5 % de la circulaire.
- **dock** : phases « TO THE AXIS » (30–200 m sur l'axe), contournement, « APPROACH » (rapprochement
  `min(3, 0,08 + 0,012·along)` m/s), points d'attente 220 m (30 s) et 20 m (20 s), « HOLD 10 m » (latéral < 0,1 m,
  angle < 2°), « FINAL ». Toute manette ou RCS amarré **désamarre**.
- **entry** : phases `plan → wait → (trim) → burn → entry → glide` (Ranger) ou `→ land` (Lander). Désorbitation
  cherchée par un worker : 16 orbites (Ranger, périgée 45 km, portée 600 km) ou 96 (Lander, 30 km, **portée 30 km**).
  L'ordinateur de vol, onglet ATTERRIR, lit la même portée (`src/entry.ts` `siteReach`) ; sans air, 45 km pour tous, ce que le
  freinage rattrape depuis une orbite basse (volé : le Ranger ne l'a plus à 70 km, le Lander à 100). Trop loin, la descente se pose où elle est, et le dit.
  Guidage d'inclinaison toutes les **2 s de temps simulé** ; incidence 40° (Ranger) / 65° (Lander) ; plafond 2,4 g
  (Ranger) / 0,85·gMax (Lander). Passation sous Mach 2,5 (Ranger) / 1,4 (Lander). Plané vers la piste : pente raide de 12,6°
  (≤ 19°) vers un point visé ≈ 3 km avant le seuil, ressource à 90 m sur 1,5°, arrondi à 12 m, toucher 450 m après, **remise de gaz** à la hauteur de décision (2 automatiques au plus), plein gaz = TOGA.
  Le plané ne remet pas de poussée ; une remise de gaz, elle, se vole aux moteurs (`missedStep`) jusqu'au retour sur l'axe.
  - **Côté de l'inclinaison** (26 nov. 2026, `src/entry.ts` `EntryGuidance.sided`) : à la première mise à jour dans l'air, le
    côté vers le site ; ensuite les inversions au-delà de la bande morte (max(4 km, 7 × v, 10 % du chemin restant)). Avant :
    côté droit d'office, gardé jusqu'à la bande morte — à Edwards, site 150 km à gauche, l'écart montait à 530 km et la passation
    tombait à 83–101 km de l'axe (4 vols sur 4 écrasés) ; après : 6,3 km, posé.
  - **Énergie de l'approche** (26 nov. 2026, `controller/computer.ts` `approach`, `entryRun.app.energy`) : la hauteur d'énergie
    (hauteur + v²/2g) contre ce que demande le chemin restant à la meilleure finesse (`bestGlide`, celle du Mach : ~2 supersonique,
    ~4,5 subsonique). Passé à plus de **20 km de l'axe** (`wide`), l'aérofrein ne mange que ce qui dépasse le besoin + 3 km ; dès
    **2,5 km sous le besoin** (`rescue`, verrouillé) : droit vers le début de la finale (plus de vent arrière parallèle), virage sur
    l'axe anticipé (rayon × tan θ/2), pas de spirale, pas plus raide que le plané ; déjà au-delà du début de finale, l'axe rejoint
    vers le seuil (`inside`). Près de l'axe, l'approche d'avant, inchangée. En finale : plus de 200 m au-dessus du profil, pente
    jusqu'à 24° et aérofrein plein ; encore 150 m trop haut au seuil, **remise de gaz** (« high »). Interrupteur de mesure
    `APPROACH` ; banc `tests/entry-glide.test.ts` (5 passations, dont les vraies d'Edwards et de Kennedy).
  - **Enregistreur de vol** (`camera.entryLog`, `controller/entry-log.ts`) : le plan, un échantillon par seconde de vol (½ s sous
    3 km), les événements, le résumé des écarts au plan ; `scripts/live-entry.ts` l'écrit en `entry-log.json`.

### 4.3 Enchaînements (ce que devient `auto`)

| Enclenché | Peut devenir |
|---|---|
| circularize (notre côté) | `node` (apside) → circularize (ajustement) → none ; ou `node` (Hohmann vers la hauteur de la mission) |
| approach | `orbit` (corps massif) ou `hover` (bouche, appareil) |
| takeoff | `circularize` → souvent `node` → circularize → none (Gargantua : `orbit`) |
| entry | `land` (Lander, ou corps sans air avec site) ; none (toucher, pas de site) |
| dock (> 3 km) | `node` (rendez-vous) → `dock` → none à la capture |
| mission FC vers un point de Lagrange ou JWST | `node` (départ, correction, insertion) → `orbit` (HALO : l'orbite Halo du plan, son A_z et sa phase) ou `keep` (LIBRATION, JWST) ; SURVOL : `node` → none |
| transfer | circularize / orbit / approach |
| node (dernier) | son `then` ou none |
| tout sauf takeoff | none au toucher |
| none (protections armées) | `hover` (sol) ou `keep` (sphère d'exclusion) |

**Pour un test : attendre l'état final** (`status().status === "orbit"`, `ourLanded`, `docked`), pas `pilot.auto` :
`auto === "circularize"` devient souvent `"node"` dans l'image suivante. De notre côté, CIRC se termine de lui-même une fois
l'orbite circulaire (« Circular: … », `auto` revient à `none`) ; près du trou, il tient le cercle sans fin.

### 4.4 Plafonds d'accélération des autopilotes

Avec `autoWarp` (défaut vrai), l'accélération **est** le plafond ; sinon le souhait du pilote, plafonné. approach :
arrivée en ~8 s ; dock : ×10 au-delà de 150 m, ×5 au-delà de 40 m, ×2 au-delà de 4 m, temps réel dedans ; keep ≤ ×10
(au point de Lagrange : ≤ ×5 000) ; orbite Halo : un tour en 90 s au plus vite (≈ 2 jours par seconde à L2 Soleil–Terre) ;
land : croisière ≤ ×1 000 puis temps réel ; entry : attente ≤ ×1 000, plan et poussée en temps réel, ≤ ×500 jusqu'à
l'interface d'entrée, ×4 dans l'air ; transfer ≤ 1e5. Dans l'air dense, tout sauf `node` est plafonné à ×4.

### 4.5 Lectures

- `__bh.game.pilotState()` : « SAS · hold X · auto Y · throttle N % · K nodes · landed ».
- `camera.flightInfo()` : `hold`, `auto`, `assist`, `director`, `entry`, `hub` ; `camera.hubInfo()` : la carte du hub
  (NODE, CIRC, ENTRY, LAND, TAKE OFF, ORBIT, APPROACH, HOLD POS, KEEP, DOCK).
- `__bh.phase()` : `control` (manual, hold, auto), `detail`, `stage`.
- `__bh.game.status()` : `status` (landed, flight, suborbital, orbit, escape, hyperbolic ; côté trou throat, plunge,
  bound, unbound), `orbit` (périgée et apogée géodésiques, `circular` = le cercle moyen visé par CIRC).
- Les messages du pilote (journal `kind: "pilot"`, `camera.onPilotMessage`) sont le seul signal d'un abandon, avec
  `auto` revenu à `none`.

---

## 5. Systèmes et limites

### 5.1 Charge, chaleur, pression

- Charge `g = |F_air/m + poussée|/g₀` (la gravité ne compte pas : une chute libre est en apesanteur ; la poussée ne
  compte qu'avec le moteur Crew). **Au-delà de `gMax` pendant plus de 0,25 s : « broke up under X g ».** Le moteur seul
  ne peut l'atteindre (plafond 0,85 gMax, posé après qu'un transfert à faible poussée eut atteint 9,7 g).
- Flux thermique au point d'arrêt (Sutton–Graves + rayonnement de Tauber–Sutton au-dessus de 9 km/s + couche de choc
  d'hydrogène des géantes) ; partagé entre bouclier (dans son cône) et coque (5 % + le reste). Pertes : bouclier >
  `shield.tMax`, coque > `hull.tMax`, pression extérieure > `pMax·(1 − 0,5·smooth(0,6 ; 1 ; T_coque/T_max))`.
- Seuils de l'air : `Q_FREE` 1 Pa (en dessous, pas d'aérodynamique, accélération libre) ; interface d'entrée
  ρ = 1e-8 kg/m³ (~125 km sur Terre) ; haut de l'air ρ = 1e-10.
- **Calcul** : flux radiatifs supportables ≈ 0,70 MW/m² (bouclier du Ranger), ≈ 1,35 MW/m² (Lander), ≈ 8 kW/m² (coque
  de l'Endurance) : l'Endurance brûle sur toute vraie entrée.
- Marges du HUD : `camera.airFlight.margins()` (bouclier, coque, g, pression, de 0 à 1).

### 5.2 Toucher et contact

- **Vitesse de crash `settings.crashSpeed` = 4,5 m/s par défaut** (le 12 m/s de `game/tuning.ts` est écrasé à chaque
  image par le réglage ; les anciennes fiches qui disent 12 sont périmées).
- Verdict du train (Ranger, Lander, notre côté) sur le taux de chute : ≤ ⅔ (3 m/s) **posé**, ≤ 4,5 **dur** (train
  endommagé), au-delà **écrasé** (« the gear collapsed »). `gearForgiving` ×3. Un contact dans les 0,5 s après un
  rebond n'est pas rejugé.
- **Basculement** (`tippedOver`) en roulant ou à l'arrêt : inclinaison au-delà de `max(atan2(portée de jambe, hauteur),
  20°)` — **calcul** ≈ 66° Ranger ; 56° Lander (`tip`, écrit dans son train). **Aucune limite de pente explicite** : la pente n'agit que par ce test et
  les forces du train.
- Atterrissage sur le ventre (Ranger, train non sorti) : posé ou dur, marqué « belly », train bloqué.
- À l'arrêt : toutes les jambes en contact, glissement < 0,05 m/s, rotation < 0,003 rad/s, manette 0 → `ourLanded`.
- Appareil sans train (Endurance) ou contact sans définition de train : axe vertical à moins de 25° de la normale et
  vitesse horizontale entre 0,5 et 220 m/s, sinon un impact au-dessus de `crashSpeed` est un crash.
- Mondes de Gargantua : règle de contact ponctuel (sans ressorts), plus deux crashs : la grande vague de Miller, les
  nuages gelés de Mann entre 1 et 3 km.
- Protection du sol (`game/spaceguard.ts`) : agit quand la descente dépasse 80 % de `crashSpeed` (90 % de la poussée,
  2 s de réaction, 20 m de marge) en enclenchant **hover** ; armée en assisté, débutant, et en réaliste avec
  `spaceAutoProtect` (défaut vrai) ; jamais sous autopilote, amarré, posé, pour un avion, ni pour un Ranger ailé à
  q > 300 Pa.

### 5.3 Perte de l'appareil

Un seul verrou, `camera.airFlight.failure`, **inactif sans `settings.damage`** (défaut vrai ; sans lui, toutes les
limites sont des alarmes). Causes : bouclier, coque, charge, pression, train cassé, crash hors du train, basculement,
impact sans train, impact sur un monde de Gargantua, vague de Miller, nuages de Mann, abattu, collision en vol dans une
salle réseau (même sans `damage`).

Ensuite (`main.ts` `craftLost`) : **en solo, le jeu se met en pause** (`settings.animate = false`) et affiche l'écran de
perte (reprendre depuis l'instantané d'avant l'entrée, « sans dégâts », recommencer). En salle : pas de pause, retour sur
la piste la plus proche après 4 s. Pour un test : `camera.airFlight.reset(fleet.active)` lève le verrou ;
`__bh.game.pause(false)` relance l'horloge.

Non destructif : les contacts coque-station et coque-appareil rebondissent (vitesse de rapprochement rendue à 0,3×,
glissement amorti) ; l'épuisement des consommables n'a pas d'autre effet que l'affichage.

### 5.4 Amarrage

Capture (notre côté, `docking.ts` `dockCheck`) : position axiale entre −0,6 et +0,3 m, **latéral < 0,3 m**, **angle
< 10°**, **rotation relative < 3°/s**, **vitesse relative < 0,5 m/s**, rapprochement > −0,02 m/s. Sinon, au contact
(axial < 0,05 m, latéral < 1,5 m) : **rebond** (vitesse normale renvoyée à 0,3×) et message « Bounced off …'s port ·
… — … at most » qui nomme le premier terme fautif. Après un désamarrage, pas de capture avant 1 m d'écart. Côté
Gargantua : mêmes limites, amarrage à moins de 5 km, pas de capture 5 s après le lâcher.

Sphère d'exclusion de l'ISS : 200 m, rapprochement limité à `0,05 + 0,005·distance` m/s, alerte à 1,5×, maintien de
station enclenché à 2× ; le couloir d'amarrage en est exempté. Note sur 20 (`game/report.ts`).

### 5.5 Systèmes et pannes (`src/game/systems.ts`)

| | Équipage | Batterie | Générateur | Conso. de base / effort | O₂ | Épurateurs |
|---|---|---|---|---|---|---|
| Ranger | 4 | 60 kWh | 4 kW | 2,6 / 6 kW | 40 kg | 14 j |
| Lander | 2 | 120 kWh | 1,6 kW | 2 / 9 kW | 20 kg | 10 j |
| Endurance | 12 | 2 MWh | 40 kW | 25 / 60 kW | 8 t | 730 j |

La navette a ses propres systèmes (§1.0, « Systèmes ») et ses propres pannes : pile à combustible, APU, pompe de fréon, fuite de la cabine, feu d'une baie, plus
le court-circuit, l'épurateur, le propulseur bloqué et la centrale inertielle.

O₂ : 0,84 kg par personne et par jour. Pannes (`settings.spaceFailures`, défaut `off` ; par heure : rare 0,05,
realistic 0,3, hard 1,5 ; tirage avec graine) : moteur (poussée 0 ; rallumage : 1 chance sur 3 de rester à 50 %), RCS
bloqué (⅓ de poussée sur un axe ; isolé : RCS à 75 %), gyroscope (dérive d'attitude), court-circuit (3× la conso.),
fuite d'O₂ (stock vide en ~6 h), épurateur ; batterie à plat : ni RCS ni roues jusqu'à 5 %. Temps de réparation : 30 s,
2 s, 5 s, 3 s, 60 s, 20 s.

### 5.6 Approximations et écarts connus

- La flotte non pilotée suit une orbite de Kepler avec J2 séculaire et décroissance due à l'air « sur rails », son
  attitude tenue fixe.
- Mondes de Gargantua : mouvement relatif linéarisé, contact ponctuel.
- Un seul modèle de réservoir pour tous (vₑ, R₀ de la scène).
- RCS : une fraction scalaire de la poussée, pas tuyère par tuyère.
- La rétroaction balistique des autopilotes au sol utilise encore `TUNING.ballistic` alors que l'intégrateur applique
  toute l'aérodynamique.
- Pas de décalage gravitationnel solaire dans τ de notre côté.
- Deux formules de Δv restant (`fcBudget` en rapidité × c, HUD en tanh) : identiques sous ~0,1 c.
- **Les grisés du HUD pour décoller et atterrir** (réglé le 11 novembre 2026 ; ils dépendaient du mauvais `else`) :
  posé, atterrir et stationnaire grisés ; en l'air au-delà d'un demi-rayon du corps, décoller et atterrir grisés.
- **La rotation de l'anneau sous un maintien** (réglé le 11 novembre 2026, `pilot.ts` ; `tests/pilot.test.ts`) : un maintien ou
  un autopilote qui pointe le nez garde la rotation de l'anneau autour de lui (avant : le roulis visé à 0, l'anneau freiné).
- **Les maintiens et CIRC près d'un monde de Gargantua** (vérifiés en vol le 11 novembre 2026, e2e `gargantua-circ`) : les
  maintiens étaient déjà justes (prograde et radial pris par rapport à Miller : une poussée prograde de 20 s monte
  l'apoapside de 2 000 à 3 623 km, le périapside gardé) ; **CIRC ne l'était pas** — il visait le cercle de Kerr autour du trou et
  freinait sans fin (périapside à −7 600 km) ; réglé : 2 000 × 4 000 → 2 913 × 2 945 km, terminé de lui-même.
- **Le décollage d'un monde de Gargantua** (réglé le 11 novembre 2026, même e2e) : posé, l'appareil ne quittait pas le sol (la
  loi voulait d'abord tourner le nez) ; et la montée qui suivait, jamais volée, visait 0,3 rayon de Hill à des km/s (une
  hyperbole une fois décollé). Maintenant : départ vertical, montée au-dessus de l'air, CIRC — U sur la glace de Mann : orbite
  277 × 304 km, « In orbit around Mann », CIRC fini en 4 min. Le placement `game.orbit` par défaut y est au-dessus de l'air.

---

## 6. Piloter depuis `__bh`

Référence complète : [BH-API.md](BH-API.md). Recettes et pièges de test : [E2E-VOLS.md](E2E-VOLS.md) §5.9.

| Pour | Appel |
|---|---|
| En orbite | `__bh.game.orbit("earth", { altKm: 400, inc: 51.6 })` (hauteurs sur la sphère du rayon équatorial) ; `orbitOver(body, lat, lon, o)` pour passer au-dessus d'un lieu |
| À côté d'un corps, au repos | `__bh.game.near("moon", { altKm: 3 })` (hover enclenché, ≤ 0,7 SOI) |
| En stationnaire au-dessus d'un lieu | `__bh.game.hoverOver("moon", 0.674, 23.473, 1.5)` (hover, **réservoirs remplis**) |
| Posé | `__bh.game.land("moon", 0.674, 23.473)` ; Terre sur une piste → `lineUp` |
| Devant une bouche du trou de ver | `__bh.game.wormhole("ours" \| "gargantua")` |
| Sur l'approche d'une piste (rentrée) | `__bh.game.glideTo("Edwards")` (80 km, 25 km, 750 m/s ; entry enclenché) ; Mach 14 : `glideTo("Edwards", 700, 55, 4500)` |
| À un état exact | `__bh.game.placeAt({ frame, X, vel, fwd, up, landed?, note })` ; ou `snapshot()` / `importSave(json, false)` |
| Changer d'appareil | `__bh.settings.vessel = "lander"`, attendre `__bh.fleet.active === "lander"` (au pas suivant, temps en marche) |
| Enclencher un autopilote | `const p = __bh.camera.pilot; p.auto = "none"; p.setAuto("land")` |
| Un maintien | `p.hold = "none"; p.setHold("retrograde")` |
| Manette | `p.throttle = 1` (lue telle quelle si aucun autopilote ne vole) ; poussée réelle `p.engineNow` |
| Accélérer le temps | `__bh.game.warp(30)` (facteur) ; `camera.requestWarp(m_per_s)` (M/s) ; `camera.setWarpAuthority(false)` pour garder la main |
| Planifier | `await __bh.camera.missionPlan({ target: "moon", arrival: "orbit", altKm: 100 })`, `missionCommit()`, `fcExecute()` ; le plan arrive d'un worker entre deux images : `await app.waitFor("!__bh.camera.planBusy")` |
| Lire | `__bh.game.status()`, `soi()`, `pilotState()`, `camera.flightInfo()`, `camera.hubInfo()` (cache 250 ms : `camera.hubCache = null`), `camera.docked`, `camera.ourLanded`, `camera.airFlight.failure`, `camera.spent * 299792458` (m/s dépensés) |
| Capturer les messages | `const said = []; const prev = c.onPilotMessage; c.onPilotMessage = (m) => { said.push(String(m)); prev?.(m); }` |

Gabarit déterministe :

```ts
const r = await app.js(`(() => {
  __bh.freeze(true);
  __bh.game.orbit("moon", { altKm: 100, inc: 30 }); __bh.game.target("moon");
  const c = __bh.camera; c.pilot.auto = "none"; c.pilot.setAuto("orbit"); __bh.game.warp(20);
  for (let i = 0; i < 30 * 120 && !c.airFlight.failure; i++) __bh.step(1 / 30);
  const st = __bh.game.status(); __bh.freeze(false);
  return { auto: c.pilot.auto, status: st.status, orbit: st.orbit, spentMps: c.spent * 299792458 };
})()`);
```

Pièges propres aux vaisseaux :
- un placement de notre côté exige une scène avec le trou de ver (`game:artemis`, `game:interstellar`), pas un
  préréglage « trou noir » classique ;
- `near`, `hoverOver`, `wormhole` ont déjà enclenché `hover` : un `setAuto("hover")` le **coupe** (un test s'en sert
  pour laisser tomber le Lander) ;
- dans la sphère de recollement du trou de ver, aucun autopilote ne vole (traversée Gargantua → nous à la main) ;
- trois pas après un placement avant de planifier ;
- les scènes du temps réel (ISS, flotte) ont besoin d'une date (`__bh.setDate(Date.UTC(2026, 9, 1, 12))` avant le
  préréglage) ;
- `runwayView()` est en cache 0,1 s (`c.runwayCache = null`), `hubInfo()` 250 ms (`c.hubCache = null`) ;
- un appareil amarré qu'on place ailleurs est libéré ;
- `game.targets()` ne liste que les corps et le trou de ver, mais `target("iss")`, `"endurance"`, `"lander"` marchent.

---

## 7. Écarts entre les docs et le code (relevés le 6 novembre 2026)

| Document | Il dit | Le code |
|---|---|---|
| [systemes/04](systemes/04-vol-commandes-camera.md), [systemes/05](systemes/05-pilote-autopilotes-atmosphere.md), PLAN-ATMOSPHERE-ORDINATEUR, `game/tuning.ts` | vitesse de crash 12 m/s | **4,5 m/s** (`settings.crashSpeed`, écrase `TUNING`) |
| [VAISSEAUX.md](VAISSEAUX.md) | le Lander ne vole pas dans l'air | `lander.flies = true` (il n'est pas `isPlane`) |
| systemes/04 §6 | rails = Kepler exact | orbite moyenne avec J2 séculaire |
| systemes/05 §4 | atterrir = G ; Échap coupe tout | atterrir = **F7** (G = train, ⇧G = entrée) ; tout relâcher = **Retour arrière** (Échap = pause) |
| systemes/05 §4, PLAN-ASSISTANT C5 | contact à 1,5 m/s des deux côtés | seulement sur les mondes de Gargantua ; notre côté : `descent.ts`, **0,8 m/s** |
| systemes/05 §4 | orbit = orbite basse 1,1 R + 12 H | tient la hauteur où il est enclenché |
| systemes/05 §4 | circularize = rappel radial doux | nœud à l'apside puis ajustement, fini sous 0,2 m/s |
| systemes/05 §3.1 | seul dock est au RCS | dock **et keep** |
| systemes/05 §4 | rebond 1,3× | rebond net 0,3× ; capture aussi sur rotation < 3°/s ; points 220 m / 20 m |
| systemes/05 §10 | guidage une fois par seconde murale ; 16 orbites ; portée du Lander 150 km | toutes les 2 s simulées ; 16 (Ranger) / 96 (Lander) ; **30 km** |
| systemes/06 | exécution des nœuds dans `controls.ts` | `controller/plan.ts` (`nodeBurn`) |
| PLAN-ASSISTANT C0 | assisté sur F4 | **⇧F4** (F4 = mode photo) |
