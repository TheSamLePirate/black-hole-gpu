// French for the flown drone (docs/PLAN-DRONE-SIM-AAA.md: src/drone/, its flight controller, its views, its OSD) — keyed by the
// English. « The drone » in fr-gis.ts is the replayed one (a track played); here, the flown one (PLAN-DRONE-SIM-AAA §4.8).
export default {
  "The drone flies by its radio's modes (Angle levels it): no stable-flight recovery":
    "Le drone vole selon les modes de sa radio (Angle le remet à plat) : pas de retour au vol stable",
  "The drone flies on the Earth only": "Le drone ne vole que sur la Terre",
  "The drone waits for the ground to load": "Le drone attend que le sol soit chargé",
  // (the OSD — ui/drone-osd.ts, DS2e —: its few words; Betaflight's codes — ACRO, ANGL, THROTTLE, BOOTGRACE… — stay as they are)
  "ARM DISABLED": "ARMEMENT REFUSÉ",
  DISARMED: "DÉSARMÉ",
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
  "Where a game pad's throttle is for the FPV drone: its right trigger, or the throttle's stick of the stick mode.":
    "Où sont les gaz du drone FPV sur une manette : la gâchette droite, ou le manche des gaz du mode choisi.",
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
};
