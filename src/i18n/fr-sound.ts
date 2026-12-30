// The sound's texts in French (audio/mixer.ts, audio/alarms.ts, ui/soundpanel.ts, ui/alarmstrip.ts, the settings' Sound group).
export default {
  "Off: everything is silent — the craft, the alarms, the voices, the radio, the music, the onboard computer. Every sound goes through one mixer (the Sound panel): its volume, then its channel's. Most of it is synthesized live, the engine placed where its nozzles are. In vacuum only the hull carries sound: from the cockpit, the cabin and the hull's mounts (dorsal, belly, nose) it is heavy and close, from the outside ones far and muffled. Starts with the first click or key (the browser's rule).":
    "Coupé : tout est silencieux — l'appareil, les alarmes, les voix, la radio, la musique, l'ordinateur de bord. Tous les sons passent par un seul mixeur (le panneau Son) : son volume, puis celui du canal. La plupart sont synthétisés en direct, le moteur placé là où sont ses tuyères. Dans le vide, seule la coque porte le son : dans le cockpit, la cabine et sur les vues de coque (dos, ventre, nez) il est lourd et proche, dehors il est lointain et étouffé. Démarre au premier clic ou à la première touche (règle du navigateur).",
  Alarms: "Alarmes",
  "The warnings and cautions, the missile warning, the A320's own aural alerts. One sounds at a time, the gravest; while it does, its name, why and what to do are written at the top of the screen. Enter silences it until it comes back.":
    "Les alarmes rouges et ambres, l'alerte missile, les alertes sonores propres à l'A320. Une seule sonne à la fois, la plus grave ; pendant ce temps, son nom, sa raison et quoi faire sont écrits en haut de l'écran. Entrée la fait taire jusqu'à ce qu'elle revienne.",
  "SAS, holds, autopilots, warp, targets, manoeuvre countdowns, spheres of influence, the radio aids' idents, the onboard computer's own sound.":
    "SAS, maintiens, autopilotes, accélération du temps, cibles, comptes à rebours des manœuvres, sphères d'influence, indicatifs des radiobalises, son propre de l'ordinateur de bord.",
  "The wind, the rain, the sea, thunder, sonic booms, explosions, the entry's roar, the runway under the wheels, the other craft and the stations.":
    "Le vent, la pluie, la mer, le tonnerre, les bangs soniques, les explosions, le grondement de la rentrée, la piste sous les roues, les autres appareils et les stations.",
  "Life support, the reaction wheels, the hull's creaks, the pilot's breathing.":
    "Le support de vie, les roues à réaction, les craquements de la coque, la respiration du pilote.",
  "Off by default. On, the score comes at the flight's great moments — the lift-off, the entry's plasma, the final, the wormhole, near Gargantua, on Miller (its tick, the film's motif) —, an organ and pads synthesized live, faded in and out; the Music panel has its other modes.":
    "Coupée par défaut. Activée, la musique vient aux grands moments du vol — le décollage, le plasma de la rentrée, la finale, le trou de ver, près de Gargantua, sur Miller (son tic-tac, le motif du film) —, un orgue et des nappes synthétisés en direct, en fondu ; le panneau Musique a ses autres modes.",

  // ---- the alarms (audio/alarms.ts)
  MISSILE: "MISSILE",
  "The radar warning receiver hears a missile guiding on you.": "Le détecteur d'alerte radar entend un missile guidé sur vous.",
  "Break hard across its path, release chaff and flares, put the ground between you.":
    "Virez sec en travers de sa trajectoire, larguez paillettes et leurres, mettez le sol entre vous et lui.",
  "PULL UP": "REMONTEZ",
  "The ground is seconds ahead on this flight path.": "Sur cette trajectoire, le sol est à quelques secondes.",
  "Wings level, pull up, full throttle, until the path clears the ground.":
    "Ailes à plat, tirez, plein gaz, jusqu'à ce que la trajectoire passe au-dessus du sol.",
  "GROUND PROXIMITY": "PROXIMITÉ DU SOL",
  "The A320's ground proximity system: the ground ahead, the sink rate, the gear or the flaps not set.":
    "L'avertisseur de proximité du sol de l'A320 : le sol devant, le taux de descente, le train ou les volets pas sortis.",
  "Do what it says; for PULL UP, full back stick and TOGA.": "Faites ce qu'il dit ; à PULL UP, manche à fond en arrière et TOGA.",
  "Lower the nose, wings level, then add thrust smoothly.": "Baissez le nez, ailes à plat, puis remettez de la poussée en douceur.",
  "The A320's repeating chime: a red failure or configuration on the ECAM.":
    "Le carillon répété de l'A320 : une panne ou une configuration en rouge sur l'ECAM.",
  "Read the red line on the ECAM and do its actions; MASTER WARN silences the chime.":
    "Lisez la ligne rouge de l'ECAM et faites ses actions ; MASTER WARN fait taire le carillon.",
  "AUTOPILOT OFF": "AUTOPILOTE DÉCONNECTÉ",
  "The cavalry charge: the autopilot has disconnected.": "La charge de cavalerie : l'autopilote s'est déconnecté.",
  "Take the sidestick, or engage the autopilot again.": "Prenez le manche, ou réengagez l'autopilote.",
  "COLLISION COURSE": "TRAJECTOIRE DE COLLISION",
  "The predicted path meets the ground or the horizon.": "La trajectoire prévue rencontre le sol ou l'horizon.",
  "Change the path now: burn prograde or radially out, or let an autopilot hold the ship.":
    "Changez de trajectoire maintenant : poussée prograde ou radiale vers l'extérieur, ou confiez le vaisseau à un autopilote.",
  "A red alert of the flight came on.": "Une alerte rouge du vol est apparue.",
  "Read it, then acknowledge it: it rings again only for a new one.":
    "Lisez-la, puis acquittez-la : elle ne resonne que pour une nouvelle.",
  "MISSILE LAUNCH": "TIR DE MISSILE",
  "An enemy has just fired a missile.": "Un ennemi vient de tirer un missile.",
  "Find it, turn across its path, get ready with chaff and flares.":
    "Repérez-le, virez en travers de sa trajectoire, préparez paillettes et leurres.",
  "TERRAIN AHEAD": "RELIEF DEVANT",
  "The flight path meets the ground within seconds.": "La trajectoire rencontre le sol dans quelques secondes.",
  "Shallow the descent or turn towards lower ground.": "Adoucissez la descente ou virez vers un terrain plus bas.",
  "ALTITUDE ALERT": "ALERTE D'ALTITUDE",
  "The C chord: the aircraft is leaving, or missing, the altitude selected.":
    "L'accord de do : l'avion quitte, ou manque, l'altitude choisie.",
  "Check the altitude selected on the FCU, and the vertical mode.": "Vérifiez l'altitude choisie au FCU, et le mode vertical.",
  "DUAL INPUT": "DOUBLE COMMANDE",
  "Both sidesticks are being moved at once.": "Les deux manches bougent en même temps.",
  "One pilot flies: release the other stick.": "Un seul pilote aux commandes : lâchez l'autre manche.",
  "EMERGENCY LOCATOR": "BALISE DE DÉTRESSE",
  "The emergency locator transmitter is on.": "La balise de détresse émet.",
  "Set the ELT switch back to ARMED if it was not meant.": "Remettez l'interrupteur ELT sur ARMED si ce n'était pas voulu.",
  "EMERGENCY CALL": "APPEL D'URGENCE",
  "The cabin is calling the cockpit.": "La cabine appelle le cockpit.",
  "Answer, or set the EMER CALL switch off.": "Répondez, ou coupez l'interrupteur EMER CALL.",
  CAUTION: "ATTENTION",
  "The A320's single chime: an amber line on the ECAM.": "Le carillon simple de l'A320 : une ligne ambre sur l'ECAM.",
  "Read the ECAM; MASTER CAUT puts its light out.": "Lisez l'ECAM ; MASTER CAUT éteint son voyant.",
  "FUEL EMPTY": "PLUS D'ERGOLS",
  "Coast, or glide to the nearest field.": "Laissez-vous dériver, ou planez jusqu'au terrain le plus proche.",
  "FUEL LOW": "ERGOLS BAS",
  "Less than 15 % of the propellant is left.": "Il reste moins de 15 % des ergols.",
  "Check the Δv budget before the next burn; an aircraft: head for a field.":
    "Vérifiez le budget de Δv avant la prochaine poussée ; en avion : rejoignez un terrain.",
  "GAME ERROR": "ERREUR DU JEU",
  "A part of the game failed and was set aside; the flight goes on.": "Une partie du jeu a échoué et a été mise de côté ; le vol continue.",
  "Nothing to do in flight. The game tools' journal has the details.":
    "Rien à faire en vol. Le journal des outils du jeu donne les détails.",

  // ---- the mixer's channels (audio/mixer.ts)
  "The warnings and cautions, the missile warning, an airliner's own aural alerts. Each is named on the screen while it sounds.":
    "Les alarmes rouges et ambres, l'alerte missile, les alertes sonores d'un avion de ligne. Chacune est nommée à l'écran pendant qu'elle sonne.",
  "TARS, the callouts, the radio, the other players.": "TARS, les annonces, la radio, les autres joueurs.",
  "The flown craft: its engines, its thrusters, its gun.": "L'appareil piloté : ses moteurs, ses propulseurs, son canon.",
  "The wind, the rain, the sea, thunder, sonic booms, explosions, the runway, the other craft and the stations.":
    "Le vent, la pluie, la mer, le tonnerre, les bangs soniques, les explosions, la piste, les autres appareils et les stations.",
  "SAS, holds, autopilots, warp, targets, the manoeuvres' countdowns, the radio aids, the onboard computer's own sound.":
    "SAS, maintiens, autopilotes, accélération du temps, cibles, comptes à rebours des manœuvres, radiobalises, son propre de l'ordinateur de bord.",
  "The buttons' clicks, the scanner.": "Les clics des boutons, le scanner.",
  "The score, off unless it is switched on.": "La musique, coupée tant qu'on ne l'active pas.",

  // ---- the panel and the strip
  "Sound and alarms": "Son et alarmes",
  "Sound — each channel's volume, mute and solo; the alarms, what they mean":
    "Son — le volume de chaque canal, muet et solo ; les alarmes, ce qu'elles veulent dire",
  "Gargantua's horizon": "L'horizon de Gargantua",
  "Impact in {0} s": "Impact dans {0} s",
  "Why it is on": "Pourquoi elle est là",
  Silenced: "Muette",
  Over: "Terminée",
  Silence: "Faire taire",
  "Silence what is on now: it rings again only if it comes back": "Faire taire ce qui sonne : ne resonne que si cela revient",
  "{0} s ago": "il y a {0} s",
  "{0} min ago": "il y a {0} min",
  "The music's panel": "Panneau Musique",

  Headphones: "Casque",
  "Every alarm, and its sound": "Toutes les alarmes, et leur son",
  Everything: "Tout",
  "Only this one: {0}": "Seulement celui-ci : {0}",
  Listen: "Écouter",
  "The sound or the alarms' channel is off: nothing to hear": "Le son ou le canal des alarmes est coupé : rien à entendre",
  "Turn on": "Activer",
  "Mute all": "Tout couper",
  Sounding: "Sonne",
  "Still on": "En cours",
  "None on now. The last ones:": "Aucune en ce moment. Les dernières :",
  "None since the game started.": "Aucune depuis le début du jeu.",
} satisfies Record<string, string>;
