// French for the flown drone (docs/PLAN-DRONE-SIM-AAA.md: src/drone/, its flight controller, its views, its OSD) — keyed by the
// English. « The drone » in fr-gis.ts is the replayed one (a track played); here, the flown one (PLAN-DRONE-SIM-AAA §4.8).

/** (DS6) The settings' per-axis labels and help, as drone/tuning.ts writes them: each axis, each term. */
function axesFr(): Record<string, string> {
  const out: Record<string, string> = {};
  const axes = [
    ["Roll", "roll", "Roulis"],
    ["Pitch", "pitch", "Tangage"],
    ["Yaw", "yaw", "Lacet"],
  ] as const;
  const terms = [
    ["P", "the push back towards the rate asked", "le rappel vers la vitesse de rotation demandée"],
    [
      "I",
      "the slow correction of a steady error (wind, an uneven frame)",
      "la correction lente d'une erreur qui dure (vent, châssis déséquilibré)",
    ],
    ["D", "the damping of the rate's changes", "l'amortissement des variations de la rotation"],
    [
      "F",
      "feedforward: the stick's own movement sent straight to the motors",
      "l'anticipation : le mouvement du manche envoyé droit aux moteurs",
    ],
  ] as const;
  for (const [en, bf, fr] of axes) {
    out[`${en}: RC rate / centre`] = `${fr} : RC rate / centre`;
    out[`${en}: Rate / max`] = `${fr} : rate / max`;
    out[`${en}: Expo`] = `${fr} : expo`;
    for (const [t, what, quoi] of terms) {
      out[`${en} ${t}`] = `${fr} ${t}`;
      out[`Betaflight's ${t.toLowerCase()}_${bf}: ${what}.`] = `${t.toLowerCase()}_${bf} de Betaflight : ${quoi}.`;
    }
  }
  return out;
}

export default {
  ...axesFr(),
  // (DS7: the drone flown — the FPV or a photo drone)
  "FPV 5″ freestyle": "FPV 5″ freestyle",
  "Betaflight's controller: Acro, Angle, Horizon, ALT HOLD; the rates and airframe below":
    "Le contrôleur de Betaflight : Acro, Angle, Horizon, ALT HOLD ; les rates et le châssis ci-dessous",
  "Photo drone 250 g": "Drone photo 250 g",
  "Stabilised: the sticks ask speeds, it holds its place and height; a 3-axis gimbal":
    "Stabilisé : les manches demandent des vitesses, il tient sa place et sa hauteur ; une nacelle 3 axes",
  "Photo drone 720 g": "Drone photo 720 g",
  "Stabilised, faster and heavier: as its owner's 104 flights measured":
    "Stabilisé, plus rapide et plus lourd : tel que l'ont mesuré les 104 vols de son propriétaire",
  "The drone flown. The FPV drones fly your rates, gains, loop and camera; the airframe rows (dry mass, pack, KV) are the 5″'s — a whoop, a cinewhoop and a 7″ fly as built. A photo drone flies its own airframe and controller. Taken at the next relaunch (⇧X).":
    "Le drone piloté. Les drones FPV volent vos rates, gains, boucle et caméra ; les lignes du châssis (masse à vide, pack, KV) sont celles du 5″ — un whoop, un cinewhoop et un 7″ volent tels que construits. Un drone photo vole son propre châssis et son contrôleur. Pris à la relance suivante (⇧X).",
  "Tiny whoop 65 mm": "Tiny whoop 65 mm",
  "25 g, 1S, ducted props: indoors and between the trees; its camera usually tilted 10–15°; no barometer (no ALT HOLD)":
    "25 g, 1S, hélices carénées : en intérieur et entre les arbres ; sa caméra d'ordinaire inclinée de 10 à 15° ; pas de baromètre (pas d'ALT HOLD)",
  "Cinewhoop 3″": "Cinewhoop 3″",
  "286 g, 4S, ducted props: smooth flights close to people and buildings; camera 10–25°":
    "286 g, 4S, hélices carénées : des vols doux près des gens et des bâtiments ; caméra à 10–25°",
  "Long range 7″": "Longue portée 7″",
  "895 g, 6S Li-ion: half an hour in the air, kilometres out; its OSD points the way home (GPS)":
    "895 g, 6S Li-ion : une demi-heure en l'air, à des kilomètres ; son OSD montre le chemin du retour (GPS)",
  "A photo drone has no turtle mode: ⇧X sets it down again": "Un drone photo n'a pas de mode tortue : ⇧X le repose",
  "Not on an FPV drone: a photo drone's mode": "Pas sur un drone FPV : un mode de drone photo",
  "Slow (position, gentle)": "Lent (position, en douceur)",
  "Normal (position)": "Normal (position)",
  "Sport (position, fast)": "Sport (position, rapide)",
  "ATTI (level, height held, drifts with the wind)": "ATTI (à plat, hauteur tenue, dérive avec le vent)",
  "A photo drone's modes: slow, normal, sport, ATTI": "Les modes d'un drone photo : lent, normal, sport, ATTI",
  "position hold": "tenue de position",
  "Not on an FPV drone: its camera's tilt is a setting (droneCamTilt)":
    "Pas sur un drone FPV : l'inclinaison de sa caméra est un réglage (droneCamTilt)",
  "A gimbal tilt in degrees, −90 (down) to 60 (up)": "Une inclinaison de nacelle en degrés, de −90 (en bas) à 60 (en haut)",
  "Gimbal at {0}°": "Nacelle à {0}°",
  GIMBAL: "NACELLE",
  // (DS6: the drone's settings — drone/tuning.ts, ui/schema.ts droneSchema)
  "Drone rates": "Drone : rates",
  "Drone controller": "Drone : contrôleur",
  "Drone airframe": "Drone : châssis",
  "Rates kind": "Sorte de rates",
  "How the three numbers of each axis turn a stick into a rotation rate (Betaflight's rates_type). The curve shows the result.":
    "Comment les trois nombres de chaque axe changent un manche en vitesse de rotation (rates_type de Betaflight). La courbe montre le résultat.",
  Actual: "Actual",
  "Centre sensitivity, max rate, expo: Betaflight's default": "Sensibilité au centre, vitesse max, expo : le défaut de Betaflight",
  Betaflight: "Betaflight",
  "RC rate, super rate, RC expo: the classic curve": "RC rate, super rate, RC expo : la courbe classique",
  "RC rate, max rate, expo": "RC rate, vitesse max, expo",
  KISS: "KISS",
  "RC rate, rate, RC curve": "RC rate, rate, RC curve",
  RaceFlight: "RaceFlight",
  "Rate, acro+, expo": "Rate, acro+, expo",
  "Betaflight's rc_rate. Actual: the centre sensitivity, ×10 °/s; Betaflight, KISS, Quick: ×0.01; RaceFlight: ×10 °/s. The curve shows what it gives.":
    "rc_rate de Betaflight. Actual : la sensibilité au centre, ×10 °/s ; Betaflight, KISS, Quick : ×0,01 ; RaceFlight : ×10 °/s. La courbe montre ce qu'il donne.",
  "Betaflight's srate. Actual, Quick: the maximum rate, ×10 °/s; Betaflight, KISS: the super rate, ×0.01; RaceFlight: acro+ %. Each kind clamps it to its own limit, as Betaflight does.":
    "srate de Betaflight. Actual, Quick : la vitesse maximale, ×10 °/s ; Betaflight, KISS : le super rate, ×0,01 ; RaceFlight : acro+ %. Chaque sorte le borne à sa propre limite, comme Betaflight.",
  "Betaflight's expo [%]: a softer centre, the same maximum.": "expo de Betaflight [%] : un centre plus doux, le même maximum.",
  "Throttle mid": "Milieu des gaz",
  "Betaflight's thr_mid: where the throttle curve's expo bends it.": "thr_mid de Betaflight : là où l'expo plie la courbe des gaz.",
  "Throttle expo": "Expo des gaz",
  "Betaflight's thr_expo: a flatter throttle around its mid, for a finer hover.":
    "thr_expo de Betaflight : des gaz plus plats autour du milieu, pour un stationnaire plus fin.",
  "Controller loop": "Boucle du contrôleur",
  "How often the drone's flight controller runs. Taken at the next relaunch.":
    "La fréquence du contrôleur de vol du drone. Prise à la prochaine relance.",
  "8 kHz": "8 kHz",
  "As a modern flight controller runs": "Comme tourne un contrôleur de vol moderne",
  "4 kHz": "4 kHz",
  "Lighter for the computer; a slightly slower response": "Plus léger pour l'ordinateur ; une réponse un peu plus lente",
  "Roll D max": "D max en roulis",
  "Betaflight's d_max_roll: D raised up to it in quick moves (0: off).":
    "d_max_roll de Betaflight : D relevé jusqu'à lui dans les mouvements vifs (0 : coupé).",
  "Pitch D max": "D max en tangage",
  "Betaflight's d_max_pitch: D raised up to it in quick moves (0: off).":
    "d_max_pitch de Betaflight : D relevé jusqu'à lui dans les mouvements vifs (0 : coupé).",
  "Angle strength": "Force d'Angle",
  "Betaflight's angle_p_gain: how hard Angle mode levels it.":
    "angle_p_gain de Betaflight : la force avec laquelle le mode Angle le remet à plat.",
  "Horizon strength": "Force d'Horizon",
  "Betaflight's horizon_level_strength: how hard Horizon mode levels it near the centre.":
    "horizon_level_strength de Betaflight : la force avec laquelle le mode Horizon le remet à plat près du centre.",
  "Angle limit": "Inclinaison max en Angle",
  "Betaflight's angle_limit: the tilt Angle mode allows at full stick.":
    "angle_limit de Betaflight : l'inclinaison permise par le mode Angle manche à fond.",
  "Acro trainer limit": "Limite de l'acro trainer",
  "Betaflight's acro_trainer_angle_limit: the tilt the acro trainer holds it under.":
    "acro_trainer_angle_limit de Betaflight : l'inclinaison sous laquelle l'acro trainer le tient.",
  "TPA rate": "Taux de TPA",
  "Betaflight's tpa_rate: how much D is lowered at full throttle.": "tpa_rate de Betaflight : la baisse de D plein gaz.",
  "TPA breakpoint": "Seuil de TPA",
  "Betaflight's tpa_breakpoint: the throttle (µs) from which TPA lowers D.":
    "tpa_breakpoint de Betaflight : les gaz (µs) à partir desquels la TPA baisse D.",
  "Anti-gravity": "Anti-gravité",
  "Betaflight's anti_gravity_gain: I boosted in quick throttle moves (0: off).":
    "anti_gravity_gain de Betaflight : I renforcé dans les mouvements vifs des gaz (0 : coupé).",
  "I-term relax cutoff": "Coupure de l'I-term relax",
  "Betaflight's iterm_relax_cutoff: I held back during quick stick moves (a filter: taken at the next relaunch).":
    "iterm_relax_cutoff de Betaflight : I retenu pendant les mouvements vifs des manches (un filtre : pris à la prochaine relance).",
  "Gyro filter": "Filtre du gyro",
  "Betaflight's gyro_lpf1_dyn_min_hz: the gyro's low-pass at low throttle, rising to twice it (0: off; taken at the next relaunch).":
    "gyro_lpf1_dyn_min_hz de Betaflight : le passe-bas du gyro à bas régime, qui monte jusqu'au double (0 : coupé ; pris à la prochaine relance).",
  "D-term filter": "Filtre de D",
  "Betaflight's dterm_lpf1_dyn_min_hz: D's low-pass at low throttle, rising to twice it (0: off; taken at the next relaunch).":
    "dterm_lpf1_dyn_min_hz de Betaflight : le passe-bas de D à bas régime, qui monte jusqu'au double (0 : coupé ; pris à la prochaine relance).",
  "Mass without its pack": "Masse sans la batterie",
  "The frame, motors, props and electronics. Its inertia scales with its mass (same geometry). Taken at the next relaunch.":
    "Le châssis, les moteurs, les hélices et l'électronique. Son inertie suit sa masse (même géométrie). Prise à la prochaine relance.",
  "Pack cells": "Éléments de la batterie",
  "The pack's cells in series: its voltage. Taken at the next relaunch.":
    "Les éléments de la batterie en série : sa tension. Pris à la prochaine relance.",
  "Pack capacity": "Capacité de la batterie",
  "The pack's nominal capacity: its weight, its flight time and its sag scale with it (estimated). Taken at the next relaunch.":
    "La capacité nominale de la batterie : son poids, le temps de vol et la chute de tension la suivent (estimé). Prise à la prochaine relance.",
  "Motor KV": "KV des moteurs",
  "The motors' speed per volt: higher, faster and hungrier on the same props (the winding scaled, estimated). Taken at the next relaunch.":
    "La vitesse des moteurs par volt : plus haut, plus vifs et plus gourmands sur les mêmes hélices (bobinage mis à l'échelle, estimé). Pris à la prochaine relance.",
  "FPV camera tilt": "Inclinaison de la caméra FPV",
  "The FPV camera's up-tilt: higher for faster flight. Taken at once.":
    "L'inclinaison de la caméra FPV vers le haut : plus haute pour voler plus vite. Prise tout de suite.",
  "FPV camera field": "Champ de la caméra FPV",
  "The FPV camera's horizontal field, rectilinear (no fisheye). Taken at once.":
    "Le champ horizontal de la caméra FPV, rectiligne (sans fisheye). Pris tout de suite.",
  "Airframe, loop and filters: taken at the next relaunch (⇧X)": "Châssis, boucle et filtres : pris à la prochaine relance (⇧X)",
  "Drone set down again with its new settings: disarmed, a fresh pack": "Drone reposé avec ses nouveaux réglages : désarmé, batterie neuve",
  "Drone profile « {0} » kept": "Profil de drone « {0} » gardé",
  "A profile needs a name": "Un profil a besoin d'un nom",
  "Drone profile « {0} » forgotten": "Profil de drone « {0} » oublié",
  "No drone profile « {0} »": "Pas de profil de drone « {0} »",
  "Drone profile « {0} » taken": "Profil de drone « {0} » pris",
  "Not a Betaflight diff: nothing taken": "Pas un diff de Betaflight : rien de pris",
  "Betaflight diff taken: {0} settings; {1} not modelled, {2} clamped, {3} lines not read":
    "Diff de Betaflight pris : {0} réglages ; {1} non modélisés, {2} bornés, {3} lignes non lues",
  "{0} drone profiles kept": "{0} profils de drone gardés",
  "Drone settings back to their defaults": "Réglages du drone revenus à leurs défauts",
  Hz: "Hz",
  mAh: "mAh",
  KV: "KV",
  "The drone flies by its radio's modes (Angle levels it): no stable-flight recovery":
    "Le drone vole selon les modes de sa radio (Angle le remet à plat) : pas de retour au vol stable",
  "The drone flies on the Earth only": "Le drone ne vole que sur la Terre",
  "The drone waits for the ground to load": "Le drone attend que le sol soit chargé",
  // (the OSD — ui/drone-osd.ts, DS2e —: its few words; Betaflight's codes — ACRO, ANGL, THROTTLE, BOOTGRACE… — stay as they are)
  "ARM DISABLED": "ARMEMENT REFUSÉ",
  DISARMED: "DÉSARMÉ",
  ARM: "ARMER",
  DISARM: "DÉSARMER",
  "SET DOWN AGAIN": "REPOSER",
  "Next flight mode": "Mode de vol suivant",
  "In flight: ⇧X again sets the drone down at its start": "En vol : encore ⇧X repose le drone à son départ",
  "Throttle cut: ⇧X again sets the drone down at its start": "Gaz coupés : encore ⇧X repose le drone à son départ",
  "LOW BATTERY": "BATTERIE FAIBLE",
  // (DS4: its props)
  "On your radio: its turtle switch": "Sur votre radio : son interrupteur tortue",
  "Turtle off": "Tortue coupée",
  "Turtle off: lower your radio's arm switch, then arm again":
    "Tortue coupée : baissez l'interrupteur d'armement de la radio, puis réarmez",
  "Turtle off: disarmed, U arms it again": "Tortue coupée : désarmé, U le réarme",
  "Turtle on": "Tortue active",
  "Turtle on: disarm, then arm again to flip it": "Tortue : désarmez puis réarmez pour le retourner",
  "Turtle on: arm, then the roll or pitch stick flips it over": "Tortue : armez, puis le manche de roulis ou de tangage le retourne",
  "F · U · G · ⇧X (drone)": "F · U · G · ⇧X (drone)",
  "The drone: its flight mode (Angle → Horizon → Acro) · arm · disarm (the throttle low, past its 5 s boot grace) · its turtle (upside down: on, arm, the roll or pitch stick flips it over) · set down again where it was set down (disarmed, a fresh pack, new props)":
    "Le drone : son mode de vol (Angle → Horizon → Acro) · armer · désarmer (gaz en bas, passé ses 5 s de démarrage) · sa tortue (à l'envers : l'activer, armer, le manche de roulis ou de tangage le retourne) · le reposer là où il a été posé (désarmé, batterie et hélices neuves)",
  "⇞ · ⇟ · F (photo drone)": "⇞ · ⇟ · F (drone photo)",
  // (DS13: ALT HOLD, the pad's layout, the tactical map)
  "T · M (drone)": "T · M (drone)",
  // (the Parrot Flypad — input/flypad.ts)
  Controllers: "Manettes",
  "Parrot Flypad (Flypad Studio)": "Parrot Flypad (Flypad Studio)",
  "Reads the Parrot Flypad shared by the Flypad Studio app (macOS) on this computer or the local network, as a game pad: its sticks, A, B, 1 (X), 2 (Y), L1 / R1 (LB / RB), L2 / R2 (LT / RT, pressed or not), Start (Menu). Its address: ws://localhost:4747/ws, or the one set by __bh.flypad.connect(url). On the drone its throttle is its left stick.":
    "Lit la manette Parrot Flypad partagée par l'app Flypad Studio (macOS) sur cet ordinateur ou le réseau local, comme une manette de jeu : ses manches, A, B, 1 (X), 2 (Y), L1 / R1 (LB / RB), L2 / R2 (LT / RT, enfoncés ou non), Start (Menu). Son adresse : ws://localhost:4747/ws, ou celle donnée par __bh.flypad.connect(url). Sur le drone, ses gaz sont son manche gauche.",
  "Flypad connected: a game pad": "Flypad connectée : une manette de jeu",
  "Flypad: Flypad Studio has lost the pad": "Flypad : Flypad Studio a perdu la manette",
  "Flypad: Flypad Studio no longer answers": "Flypad : Flypad Studio ne répond plus",
  "The FPV drone: its ALT HOLD (Betaflight's — on, armed, the throttle raised once: the height held, the throttle stick climbs or descends about its middle; no barometer on the tiny whoop) · its tactical map full screen (its trace coloured by its height, its home, a race's gates)":
    "Le drone FPV : son ALT HOLD (celui de Betaflight — activé, armé, les gaz montés une fois : la hauteur tenue, le manche des gaz monte ou descend autour de son milieu ; pas de baromètre sur le tiny whoop) · sa carte tactique en plein écran (sa trace colorée par sa hauteur, son point de départ, les portes d'une course)",
  "Pad (drone)": "Manette (drone)",
  "A arm · B turtle · X mode · Y set down again · RT throttle (photo drone: gimbal down; LT up) · RB ALT HOLD (photo drone: next mode) · LB next view · D-pad ↑ ↓ the FPV camera's tilt ±5° (photo drone: gimbal level · down) · D-pad ← → the map's range · L3 the map · R3 a photo · View ⌫ · Menu pause":
    "A armer · B tortue · X mode · Y reposer · RT gaz (drone photo : nacelle vers le bas ; LT vers le haut) · RB ALT HOLD (drone photo : mode suivant) · LB vue suivante · croix ↑ ↓ inclinaison de la caméra FPV ±5° (drone photo : nacelle à l'horizontale · vers le bas) · croix ← → portée de la carte · L3 la carte · R3 une photo · View ⌫ · Menu pause",
  "A photo drone holds its height itself: no ALT HOLD switch": "Un drone photo tient sa hauteur tout seul : pas d'interrupteur ALT HOLD",
  "ALT HOLD off": "ALT HOLD coupé",
  "ALT HOLD on": "ALT HOLD activé",
  "ALT HOLD off: the throttle is yours again": "ALT HOLD coupé : les gaz sont de nouveau à vous",
  "ALT HOLD on: the height held once in the air": "ALT HOLD activé : la hauteur sera tenue une fois en l'air",
  "ALT HOLD: THROTTLE UP TO ENGAGE": "ALT HOLD : MONTEZ LES GAZ POUR L'ENGAGER",
  "ALT HOLD: the height held — the left stick climbs or descends":
    "ALT HOLD : la hauteur tenue — le manche gauche fait monter ou descendre",
  "No barometer on this drone's board: no ALT HOLD": "Pas de baromètre sur la carte de ce drone : pas d'ALT HOLD",
  "Paris: « GIS data » on in flight — the Eiffel Tower's own model":
    "Paris : « Données SIG » allumé en vol — le vrai modèle de la tour Eiffel",
  "On your radio: its ALT HOLD switch": "Sur votre radio : son interrupteur ALT HOLD",
  "Photo taken: the view saved as a PNG": "Photo prise : la vue enregistrée en PNG",
  "Tactical map hidden": "Carte tactique masquée",
  "Tactical map shown": "Carte tactique affichée",
  "altitude hold": "tenue d'altitude",
  "Map range: {0}": "Portée de la carte : {0}",
  "FPV camera tilt: {0}°": "Inclinaison de la caméra FPV : {0}°",
  RANGE: "PORTÉE",
  "Drone map": "Carte du drone",
  "Drone: tactical map": "Drone : carte tactique",
  "A small map in a corner of the drone's OSD: the ground (OpenStreetMap) under the drone, heading up, its trace coloured by its height over its take-off, its home, a race's gates, the room's other drones. M opens it full screen; the pad's L3 shows or hides it.":
    "Une petite carte dans un coin de l'OSD du drone : le sol (OpenStreetMap) sous le drone, cap en haut, sa trace colorée par sa hauteur au-dessus de son décollage, son point de départ, les portes d'une course, les autres drones du salon. M l'ouvre en plein écran ; L3 sur la manette l'affiche ou la masque.",
  "Drone: map range": "Drone : portée de la carte",
  "The map's range: from the drone at its centre to its nearer edge. The pad's D-pad ← and → step it.":
    "La portée de la carte : du drone en son centre à son bord le plus proche. Les flèches ← et → de la croix de la manette la changent.",
  "50 m": "50 m",
  "100 m": "100 m",
  "200 m": "200 m",
  "500 m": "500 m",
  "1 km": "1 km",
  "2 km": "2 km",
  "The photo drone: its gimbal up · down (−90° to +60°, the pad's LT · RT) · its mode (slow → normal → sport → ATTI); its throttle centred — held, it climbs or descends; let go, it holds its height":
    "Le drone photo : sa nacelle vers le haut · le bas (−90° à +60°, LT · RT à la manette) · son mode (lent → normal → sport → ATTI) ; ses gaz centrés — tenus, il monte ou descend ; lâchés, il tient sa hauteur",
  "PROP BROKEN": "HÉLICE CASSÉE",
  "PROP DAMAGED": "HÉLICE ABÎMÉE",
  "A prop broke off: ⇧X sets the drone down again with new props": "Une hélice a cassé : ⇧X repose le drone avec des hélices neuves",
  "A prop chipped: the drone shakes and pulls": "Une hélice s'est abîmée : le drone vibre et tire",
  // (its keys — DS2e —: F, U, ⇧X)

  "No drone flown": "Aucun drone piloté",
  // (its pad and its radio — DS3)
  "Drone: stick mode": "Drone : mode des manches",
  "Mode 1": "Mode 1",
  "Mode 2": "Mode 2",
  "Mode 3": "Mode 3",
  "Mode 4": "Mode 4",
  "Left: pitch and yaw · right: throttle and roll": "Gauche : tangage et lacet · droite : gaz et roulis",
  "Left: throttle and yaw · right: pitch and roll — the most common":
    "Gauche : gaz et lacet · droite : tangage et roulis — le plus courant",
  "Left: pitch and roll · right: throttle and yaw": "Gauche : tangage et roulis · droite : gaz et lacet",
  "Left: throttle and roll · right: pitch and yaw": "Gauche : gaz et roulis · droite : tangage et lacet",
  "Which of a game pad's sticks flies what on the FPV drone, as a radio's modes. A radio's own mode is set on the radio: its channels are already its sticks' functions.":
    "Quel manche d'une manette fait quoi sur le drone FPV, comme les modes d'une radio. Le mode d'une radio se règle sur la radio : ses voies sont déjà les fonctions de ses manches.",
  "Drone: throttle on the pad": "Drone : gaz à la manette",
  "Right trigger": "Gâchette droite",
  "Released: no throttle; pressed fully: full throttle": "Relâchée : pas de gaz ; enfoncée : plein gaz",
  "Its stick": "Son manche",
  "As a radio's: down no throttle, up full — the pad's spring holds it at half":
    "Comme une radio : en bas pas de gaz, en haut plein gaz — le ressort de la manette le tient à moitié",
  "Centred stick (3D)": "Manche centré (3D)",
  "Released: no thrust; up: thrust; down: the motors reversed — a 3D drone's":
    "Relâché : aucune poussée ; en haut : la poussée ; en bas : les moteurs inversés — comme un drone 3D",
  "Where a game pad's throttle is for the FPV drone. Centred stick: the throttle's stick of the stick mode flies it as a 3D drone — let go, no thrust; pushed up, the thrust; pulled down, the motors spin backwards and push the other way (Betaflight's 3D mode, taken while disarmed). Right trigger: released no throttle. Its stick: as a radio's, its spring holds it at half throttle. A photo drone and ALT HOLD read the centred stick as a climb either way.":
    "Où sont les gaz du drone FPV sur une manette. Manche centré : le manche des gaz du mode choisi le pilote comme un drone 3D — lâché, aucune poussée ; poussé, la poussée ; tiré vers le bas, les moteurs tournent à l'envers et poussent dans l'autre sens (le mode 3D de Betaflight, pris drone désarmé). Gâchette droite : relâchée, pas de gaz. Son manche : comme une radio, son ressort le tient à mi-gaz. Un drone photo et l'ALT HOLD lisent de toute façon le manche centré comme une montée.",
  "3D mode: the throttle stick let go is no thrust, pulled down it reverses the motors":
    "Mode 3D : manche des gaz lâché, aucune poussée ; tiré vers le bas, il inverse les moteurs",
  "3D mode off": "Mode 3D coupé",
  "Drone: symmetric 3D props": "Drone : hélices 3D symétriques",
  "The FPV drone's props symmetric, as a 3D drone's: spun backwards — the 3D mode's lower range, the turtle — they push as hard as forwards. Off: ordinary cambered props, which keep only about half their thrust backwards. Swapped on the ground: a change made in flight waits for the disarm.":
    "Les hélices du drone FPV symétriques, comme celles d'un drone 3D : tournées à l'envers — le bas du mode 3D, la tortue —, elles poussent autant qu'à l'endroit. Coupé : des hélices ordinaires, cambrées, qui ne gardent qu'environ la moitié de leur poussée à l'envers. Elles se changent au sol : un changement fait en vol attend le désarmement.",
  "Arm switch on — not armed: let the throttle stick go to its middle (3D)":
    "Interrupteur d'armement levé — pas armé : lâchez le manche des gaz au centre (3D)",
  "On your radio: its arm switch": "Sur votre radio : son interrupteur d'armement",
  "On your radio: its flight mode switch": "Sur votre radio : son interrupteur de mode",
  "No radio plugged in": "Aucune radio branchée",
  "Drone FPV": "Drone FPV",
  "A 5-inch FPV quad, 650 g, flown by its own Betaflight controller — chosen, it waits on the ground 3 m before the camera, disarmed (U arms it)":
    "Un quadricoptère FPV de 5 pouces, 650 g, piloté par son propre contrôleur Betaflight — choisi, il attend au sol 3 m devant la caméra, désarmé (U l'arme)",
  turtle: "le retournement (turtle)",
  "Fly a craft first: the drone is taken from the pilot's seat":
    "Pilotez d'abord un appareil : le drone se prend depuis le poste du pilote",
  "Drone disarmed": "Drone désarmé",
  "Drone armed": "Drone armé",
  "Arm switch on — not armed: {0}": "Interrupteur d'armement levé — pas armé : {0}",
  "Flight mode: {0}": "Mode de vol : {0}",
  "Angle (it levels itself)": "Angle (il se remet à plat)",
  Horizon: "Horizon",
  Acro: "Acro",
  "Drone set down again: disarmed, a fresh pack": "Drone reposé : désarmé, batterie neuve",
  "Not on the drone: a spacecraft's function": "Pas sur le drone : une fonction de vaisseau",
  "Not on the drone: a jet's function": "Pas sur le drone : une fonction d'avion",
  // (DS10: the races)
  "No such course: {0}": "Pas de circuit « {0} »",
  "Fly the drone first: a race is flown with it": "Prenez d'abord le drone : une course se vole avec lui",
  "{0}: through the start gate to start the clock — {1} laps": "{0} : passez la porte de départ pour lancer le chrono — {1} tours",
  "No race": "Aucune course",
  "Race left: {0}": "Course quittée : {0}",
  "No race: start one first": "Aucune course : lancez-en une d'abord",
  "The demonstration flies the course": "La démonstration vole le circuit",
  "You fly the course": "Vous volez le circuit",
  "The demonstration flies an FPV drone, not a photo drone": "La démonstration vole un drone FPV, pas un drone photo",
  "Demonstration: the course flown for you — touch a stick or ⌫ to take over":
    "Démonstration : le circuit volé pour vous — touchez un manche ou ⌫ pour reprendre la main",
  "Your controls: the demonstration let go": "À vous : la démonstration a lâché les commandes",
  "Go — lap 1/{0}": "Top — tour 1/{0}",
  "Gate {0}/{1} missed · {2} m {3} — turn back for it": "Porte {0}/{1} manquée · {2} m {3} — revenez la passer",
  "#{0} on the board": "{0}ᵉ du classement",
  "Lap {0}: {1}": "Tour {0} : {1}",
  "Finished: {0} — best lap {1}": "Arrivée : {0} — meilleur tour {1}",
  "the demonstration": "la démonstration",
  BEST: "MEILL",
  DEMO: "DÉMO",
  "TO THE START GATE": "VERS LA PORTE DE DÉPART",
  FINISH: "ARRIVÉE",
  LAP: "TOUR",
  GATE: "PORTE",
  LINE: "LIGNE",
  "Challenges, races and fights": "Défis, courses et combats",
  "Drone races": "Courses de drone",
  "{0} laps · {1} gates · gold lap {2} s": "{0} tours · {1} portes · tour en or {2} s",
  Demonstration: "Démonstration",
  Race: "Courir",
  "Leave the race": "Quitter la course",
  // (DS10b: the lessons)
  LESSON: "LEÇON",
  "Drone lessons": "Leçons de drone",
  "{0} steps": "{0} étapes",
  graded: "noté",
  "Leave the lesson": "Quitter la leçon",
  "No such lesson: {0}": "Pas de leçon {0}",
  "Fly the drone first: a lesson is flown with it": "Prenez d'abord le drone : une leçon se vole avec lui",
  "The lessons fly an FPV drone, not a photo drone": "Les leçons se volent avec un drone FPV, pas un drone photo",
  "No lesson": "Aucune leçon",
  "Lesson left: {0}": "Leçon quittée : {0}",
  "{0}: {1}/100": "{0} : {1}/100",
};
