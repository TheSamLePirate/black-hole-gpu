// French for the war mode (docs/PLAN-GUERRE-AAA.md): the damage by zones (W4 — controller/damage.ts, ui/hud/alerts.ts), the air fleet.
export default {
  // ---- the damage's words (game/damage.ts hitZone, stepDamage: said on the pilot's line, the radio)
  "ENGINE FIRE": "FEU MOTEUR",
  "ENG 1 FIRE": "FEU MOTEUR 1",
  "ENG 2 FIRE": "FEU MOTEUR 2",
  "ENGINE FAILED": "MOTEUR EN PANNE",
  "ENG 1 FAILED": "MOTEUR 1 EN PANNE",
  "ENG 2 FAILED": "MOTEUR 2 EN PANNE",
  "LEFT WING DAMAGED": "AILE GAUCHE ENDOMMAGÉE",
  "RIGHT WING DAMAGED": "AILE DROITE ENDOMMAGÉE",
  "PITCH CONTROL DEGRADED": "PROFONDEUR DÉGRADÉE",
  "YAW CONTROL DEGRADED": "DIRECTION DÉGRADÉE",
  "FUEL LEAK": "FUITE DE CARBURANT",
  "GEAR DAMAGED": "TRAIN ENDOMMAGÉ",
  // ---- the alerts (ui/hud/alerts.ts)
  ENGINE: "MOTEUR",
  "ENG {0}": "MOT {0}",
  "{0} FIRE": "FEU {0}",
  "{0} FAILED": "{0} EN PANNE",
  "FLIGHT CONTROLS {0} %": "COMMANDES DE VOL {0} %",
  "FUEL LEAK {0} KG/MIN": "FUITE CARBURANT {0} KG/MIN",
  "GEAR DAMAGED · JAMMED": "TRAIN ENDOMMAGÉ · BLOQUÉ",
  "STRUCTURE · G LIMIT {0} %": "STRUCTURE · LIMITE G {0} %",
  "A hit set the engine on fire: it burns on, eating the engine — its thrust falling, failed past three quarters.":
    "Un impact a mis le feu au moteur : il brûle et le ronge — sa poussée baisse, il tombe en panne passé les trois quarts.",
  "Throttle back, fire the extinguisher (the wheel, or __bh.camera.extinguish()) — an A320: the ECAM's procedure, its agents.":
    "Réduisez les gaz, déclenchez l'extincteur (la roue, ou __bh.camera.extinguish()) — en A320 : la procédure de l'ECAM, ses agents.",
  "The engine is out: hit, or burnt out.": "Le moteur est arrêté : touché, ou consumé.",
  "Glide: keep the best glide speed, turn towards the nearest field.":
    "Planez : tenez la vitesse de meilleure finesse, virez vers le terrain le plus proche.",
  "A half wing hit has lost its lift: the craft rolls towards it, the ailerons holding it back while they can.":
    "Une demi-aile touchée a perdu sa portance : l'avion roule de son côté, les ailerons le retiennent tant qu'ils peuvent.",
  "Keep the speed up — the ailerons stronger —, the bank towards the good wing; land fast and flat.":
    "Gardez de la vitesse — les ailerons plus efficaces —, l'inclinaison vers la bonne aile ; posez-vous vite et à plat.",
  "The control surfaces, or their hydraulics, are hit: the craft answers slower, less.":
    "Les gouvernes, ou leur hydraulique, sont touchées : l'avion répond plus lentement, moins fort.",
  "Fly gently, ahead of it.": "Pilotez en douceur, en anticipant.",
  "A tank is holed: the fuel runs out of it.": "Un réservoir est percé : le carburant s'en échappe.",
  "Head for the nearest field — the fuel will not last.": "Rejoignez le terrain le plus proche — le carburant ne durera pas.",
  "The landing gear is hit: it no longer moves.": "Le train est touché : il ne bouge plus.",
  "Up: a belly landing on a long runway, or eject.": "Rentré : un atterrissage sur le ventre sur une longue piste, ou l'éjection.",
  "The structure is hit: it bears less load.": "La structure est touchée : elle supporte moins de charge.",
  "No hard turns: the load limit is lowered.": "Pas de virage serré : la limite de facteur de charge est abaissée.",
  // ---- the extinguisher, the gear (controller/damage.ts, main.ts)
  "Extinguisher fired — the fire still burns": "Extincteur déclenché — le feu brûle encore",
  "Extinguisher fired — fire out, the engine shut down": "Extincteur déclenché — feu éteint, moteur coupé",
  "No extinguisher left": "Plus d'extincteur",
  "Agent discharged": "Agent déchargé",
  "No fire to put out": "Aucun feu à éteindre",
  "Landing gear damaged: jammed": "Train endommagé : bloqué",
  // ---- the air fleet (main.ts onPossess)
  "Near the Earth only": "Près de la Terre seulement",
};
