// The failures' checklists for the crew's EECOM view (PLAN-VAISSEAUX K4), in the console's two languages: the game's
// own (game/systems.ts CHECKLISTS) in English, and as its French dictionary has them — the console loads neither the
// game's systems nor its dictionaries; a test keeps the three in step.
import { lang } from "./lang";

type Checklist = { title: string; steps: string[]; action: string };
export const CHECKLISTS_FR: Record<string, Checklist> = {
  engine: {
    title: "MOTEUR PRINCIPAL ÉTEINT",
    steps: ["Gaz à zéro", "Vérifier la pression d'alimentation en ergols", "Attendre 30 s que la chambre refroidisse", "Allumeurs armés"],
    action: "RALLUMER",
  },
  rcsStuck: {
    title: "PROPULSEUR RCS BLOQUÉ OUVERT",
    steps: ["Identifier le bloc par la dérive", "Tenir l'attitude au SAS", "Fermer les vannes d'isolement du bloc"],
    action: "ISOLER LE BLOC",
  },
  gyro: {
    title: "DÉRIVE DE LA CENTRALE INERTIELLE",
    steps: ["Comparer l'attitude au viseur d'étoiles", "Relâcher les maintiens", "Sélectionner la centrale de secours"],
    action: "PASSER SUR LA CENTRALE DE SECOURS",
  },
  bus: {
    title: "COURT-CIRCUIT DU BUS PRINCIPAL",
    steps: [
      "Délester les charges non essentielles",
      "Ouvrir le disjoncteur du bus en défaut",
      "Basculer les charges essentielles sur le bus B",
    ],
    action: "COUPLAGE DES BUS",
  },
  o2Leak: {
    title: "FUITE D'OXYGÈNE CABINE",
    steps: [
      "Scaphandres, casques fermés",
      "Localiser la fuite par la chute de pression",
      "Fermer la vanne d'intercommunication du réservoir",
    ],
    action: "FERMER LA VANNE",
  },
  scrubber: {
    title: "ÉPURATEUR DE CO₂ EN PANNE",
    steps: ["Vérifier la pression partielle de CO₂", "Monter l'adaptateur de la cartouche de secours", "Relancer le ventilateur"],
    action: "MONTER LA CARTOUCHE DE SECOURS",
  },
  fuelCell: {
    title: "PILE À COMBUSTIBLE EN PANNE",
    steps: [
      "Lire la tension de la pile et la température de son empilement",
      "Réduire les charges de son bus principal",
      "Couplage : ON pour le bus mort et un bus vivant",
    ],
    action: "FERMER SA VANNE DE RÉACTIFS, COUPLER LE BUS",
  },
  apu: {
    title: "APU EN SURVITESSE",
    steps: [
      "Identifier l'unité par sa pression hydraulique",
      "Vérifier les deux autres : 3 000 psi",
      "Doucement aux commandes : deux circuits portent les gouvernes",
    ],
    action: "APU ARRÊTÉ, VANNE DE CARBURANT FERMÉE",
  },
  freon: {
    title: "POMPE D'UNE BOUCLE FRÉON EN PANNE",
    steps: ["Identifier la boucle par son débit", "Éteindre ce qui peut l'être", "Vérifier la température de sortie de l'évaporateur"],
    action: "PASSER SUR LA POMPE B",
  },
  cabinLeak: {
    title: "FUITE DE LA CABINE",
    steps: [
      "Visières baissées, oxygène des combinaisons",
      "Lire dP/dt : le temps restant avant 8 psi",
      "Fermer les évents et les écoutilles une par une",
    ],
    action: "COLMATER LA FUITE",
  },
  avFire: {
    title: "FEU DANS UNE BAIE AVIONIQUE",
    steps: ["Identifier la baie par ses détecteurs de fumée", "Visières baissées", "Armer la bouteille de la baie (panneau L1)"],
    action: "PERCUTER LA BOUTEILLE",
  },
  gpc: {
    title: "CALCULATEUR EN PANNE",
    steps: [
      "Le repérer sur la matrice d'état (panneau O1) : le voyant jaune",
      "Ses écrans sont barrés : lire les autres",
      "Ses rampes de propulseurs sont perdues jusqu'à une orbite sûre",
    ],
    action: "CALCULATEUR ÉTEINT, SES ÉCRANS À UN AUTRE",
  },
  gpcSet: {
    title: "CALCULATEURS PRIMAIRES PERDUS",
    steps: ["Les commandes ne répondent plus : personne ne pilote", "Calculateur 5 sur RUN, sa sortie sur BACKUP (panneau O6)"],
    action: "ENGAGER LE SECOURS",
  },
};

export const CHECKLISTS_EN: Record<string, Checklist> = {
  engine: {
    title: "MAIN ENGINE OUT",
    steps: ["Throttle to zero", "Check propellant feed pressure", "Wait 30 s for the chamber to cool", "Igniters armed"],
    action: "RELIGHT",
  },
  rcsStuck: {
    title: "RCS THRUSTER STUCK OPEN",
    steps: ["Identify the quad by the drift", "Hold the attitude with the SAS", "Close the quad's isolation valves"],
    action: "ISOLATE THE QUAD",
  },
  gyro: {
    title: "IMU DRIFT",
    steps: ["Compare the attitude with the star tracker", "Release the holds", "Select the backup IMU"],
    action: "SWITCH TO THE BACKUP IMU",
  },
  bus: {
    title: "MAIN BUS SHORT",
    steps: ["Shed the non-essential loads", "Open the faulty bus's breaker", "Tie the essential loads to bus B"],
    action: "BUS TIE",
  },
  o2Leak: {
    title: "CABIN OXYGEN LEAK",
    steps: ["Suits on, helmets closed", "Find the leak by the pressure drop", "Close the tank's cross-feed valve"],
    action: "CLOSE THE VALVE",
  },
  scrubber: {
    title: "CO₂ SCRUBBER FAILED",
    steps: ["Check the CO₂ partial pressure", "Fit the spare cartridge's adapter", "Restart the fan"],
    action: "FIT THE SPARE CARTRIDGE",
  },
  fuelCell: {
    title: "FUEL CELL FAILED",
    steps: [
      "Read the cell's volts and its stack temperature",
      "Reduce the loads of its main bus",
      "Main bus tie: ON for the dead bus and a live one",
    ],
    action: "SHUT ITS REACTANT VALVE, TIE THE BUS",
  },
  apu: {
    title: "APU OVERSPEED",
    steps: [
      "Identify the unit by its hydraulic pressure",
      "Check the two others: 3,000 psi",
      "Easy on the controls: two systems carry the surfaces",
    ],
    action: "APU OFF, FUEL VALVE SHUT",
  },
  freon: {
    title: "FREON LOOP PUMP OUT",
    steps: ["Identify the loop by its flow", "Power down what can be", "Check the evaporator's outlet temperature"],
    action: "SELECT PUMP B",
  },
  cabinLeak: {
    title: "CABIN LEAK",
    steps: ["Visors down, suits' oxygen on", "Read dP/dt: the time left to 8 psi", "Close the vents and the hatches one by one"],
    action: "PLUG THE LEAK",
  },
  avFire: {
    title: "AVIONICS BAY FIRE",
    steps: ["Identify the bay by its smoke detectors", "Visors down", "Arm the bay's bottle (panel L1)"],
    action: "DISCHARGE THE BOTTLE",
  },
  gpc: {
    title: "COMPUTER FAILED",
    steps: [
      "Identify it on the status matrix (panel O1): the yellow lamp",
      "Its displays are crossed out: read the others",
      "Its thrusters' manifolds are lost until a safe orbit",
    ],
    action: "GPC OFF, ITS DISPLAYS TO ANOTHER",
  },
  gpcSet: {
    title: "PRIMARY COMPUTERS LOST",
    steps: ["The controls no longer answer: nobody flies", "GPC 5 in RUN, its output in BACKUP (panel O6)"],
    action: "ENGAGE THE BACKUP",
  },
};
/** a failure's checklist in the console's language (none: an unknown failure, a newer pilot's) */
export const checklistOf = (kind: string): Checklist | undefined => (lang() === "fr" ? CHECKLISTS_FR : CHECKLISTS_EN)[kind];
