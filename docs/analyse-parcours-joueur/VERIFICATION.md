# Vérification des parcours et outils côté joueur

[Synthèse et proposition](README.md) · [Cartographie du code](CARTOGRAPHIE.md)

## Ce que « dans tous les cas » peut vouloir dire

| Portée | Garantie visée | Preuve attendue |
|---|---|---|
| Catalogue et règles | Chaque contenu déclaré est atteignable depuis une entrée prévue ou présente un motif de verrouillage. Chaque action exposée a un résultat prévu pour les classes de contexte déclarées. | Inventaire généré par lecture des catalogues et validateur de références, prérequis, droits, sorties et motifs. Inclure les missions construites par le joueur et les anciennes sauvegardes via leur validation de format. |
| États et transitions | Dans le périmètre d’un modèle fini explicite, aucun état atteignable ne perd à la fois la sortie, le retour et la possibilité de reprendre. Une action est acceptée, refusée avec motif, ou en attente avec une issue définie. | Exploration du graphe à partir des entrées réelles du produit. Explorer aussi les déclencheurs refusés, les annulations et les courses temporelles bornées. Garder la trace minimale qui mène à un état incohérent. |
| Code branché au jeu | Pour les traces jouées, les entrées, les effets métier et le résultat visible correspondent au contrat. | Tests TypeScript sur les vrais points d’entrée de transition avec effets contrôlables, puis scénarios navigateur qui agissent sur les contrôles du joueur. Les observations du modèle, du code et de l’interface restent distinctes. |
| Sensation et lisibilité | Un joueur comprend où il est, ce que le jeu attend et comment revenir. | Parcours observés avec joueurs et agents d’interface, plusieurs dispositifs et un échantillon de conditions WebGPU, données et réseau. Verbatim, chronologie et observations pour les frictions. |

Un produit cartésien de tous les lieux, missions, appareils, vues et menus traiterait des millions de variations possibles comme si elles portaient toutes une nouvelle règle. Le nombre de cas à vérifier dépend surtout des **conditions qui changent une décision**. Par exemple, pour le départ terre d’un vaisseau, les classes pertinentes commencent par « appareil peut se poser / appareil ne peut pas se poser », « site compatible / incompatible », « contact prêt / attente / échec ». Garder tous les lieux au catalogue, vérifier leurs données et soumettre un représentant de chaque classe au même trajet. Ajouter des cas nommés pour les limites physiques, de données ou de rendu, par exemple un départ piste fiable et un départ sur relief en chargement, séparément des états d’interface.

Pour les croisements ordinaires, couvrir chaque paire de dimensions pertinentes sous contraintes. Ajouter des triplets imposés là où les règles interagissent, comme **salle × perte GPU × carte ouverte**, **activité guidée × focus repris par un menu × changement de propriétaire** et **ancien départ × nouveau départ × chargement résolu hors ordre**. Exiger les deux ordres d’événements quand ils changent le résultat. Utiliser des générations et des classes d’équivalence explicites pour borner les graphes. Conserver les limites de l’exploration dans le rapport.

## Contrats de transition à écrire en premier

| Action ou événement | Postcondition indépendante de l’interface | Ce que le joueur devrait percevoir |
|---|---|---|
| Valider le lancement | Une demande possède le départ. Validation avant effets irréversibles, préparation annulable, publication par la demande courante. Sur refus, le contexte courant reste utilisable. Si un effet ne se restaure pas, conduire à un état de récupération déclaré. | Fiche avec appareil et destination, attente avec motif, issue claire. Annuler ramène à la fiche. Un départ qui remplace un vol en cours le dit avant la validation. |
| Annuler ou lancer B pendant A | Tous les résultats tardifs de A, y compris les erreurs, sont ignorés par le coordinateur. Un seul démarrage gagne. Préparer en amont ce qui peut être abandonné avant de toucher la session. | Un seul départ et un seul résultat annoncé. Aucune reprise de A après l’annulation ou la validation de B. |
| Ouvrir puis fermer un outil | La surface possède le focus prévu. Ses droits sur les entrées et sur la marche du temps sont composables. L’ouverture et la fermeture n’émettent ni ordre de vol ni changement d’activité implicite. | Escape, Retour manette et bouton Retour produisent la fermeture attendue. Le libellé de contexte précise si le vol continue. |
| Rendre le poste au joueur | La passation publie le propriétaire et la phase. Une commande préparée sous un ancien contexte est réévaluée au moment d’agir. Relâcher une cause de blocage laisse les autres actives. | « À vous » correspond au moment où les commandes répondent. La perte GPU ou une pause encore active garde son message. |
| Revenir d’une caméra, d’une photo, d’un replay ou du Studio | La session distingue le vol actif du lecteur d’enregistrement ou du rendu. La fermeture restaure uniquement ce que la surface a acquis et vérifie que la session de destination existe encore. | Le bouton dit si on revient à la vue, au vol, à la salle ou à la fiche. Un rendu annulé rend un contexte utilisable. |
| Abandonner, relancer ou charger | Les effets propres à l’activité cédante sont nettoyés selon sa famille. Relancer ouvre la même fiche et les options rejouables. Un chargement indique l’activité sauvegardée et ce qui peut reprendre. | Pas de relais, d’objectif ou de mode de vol résiduel issu de l’activité terminée, sauf conservation prévue et signalée par le contrat. |
| Quitter ou rejoindre une salle | Les droits et l’autorité temporelle changent avec la session réseau effective. Les événements d’une salle quittée ne contrôlent pas le nouveau poste. La reconnexion indique si une resynchronisation est nécessaire. | Le joueur sait si le monde continue, qui pilote et quand un retour à la partie locale est effectif. |

## Scénarios de référence proposés

| Priorité | Situation à jouer plus tard | Variantes qui justifient un cas |
|---|---|---|
| P0 | J’arrive au titre lent, lance quelque chose, reviens et choisis autre chose. | Aéroport hors cache demandé avant un départ connu. Ressource refusée, délai dépassé, ancienne réponse reçue après la nouvelle. |
| P0 | J’entre en leçon guidée depuis mon A320 puis je reprends la main. | Choix guidé/démonstration/essai, fiche annulée, carte ouverte lors de la passation, sortie de leçon vers le bilan, autre leçon lancée. Répéter avec un départ spatial. |
| P0 | J’utilise la roue, le jeu perd le focus, je reprends avec un autre dispositif. | Tab court, long, répétition et relâchement après changement de vue/appareil. Manette, tactile et recherche ouverte. Aucun geste ancien ne déclenche de commande. |
| P0 | En salle, je consulte, je perds la connexion ou le GPU, puis je reprends. | Pilote et lecteur d’instruments. Menu ouvert pendant le retour, sortie volontaire avant une réponse tardive, rétablissement du poste sans retour en arrière du temps commun. |
| P0 | Je quitte le cockpit pour la caméra, passe en photo et reviens. | Au sol/en vol, avec/sans appareil piloté, photo sans rendu et rendu annulé, replay interrompu. Exercer le retour avec un menu au-dessus. |
| P1 | Je pose, je sors, je marche et je remonte. | Trappe accessible/hors de portée, véhicule mobile ou posé, marche par Atlas. Sur Terre, Lune et Mars selon le parcours. Le contact ne dépend pas de la vue. |
| P1 | Je cherche une carte et j’envisage une action sur la destination. | Orbite sans sol proche, carte tactique disponible ou absente, route modifiée, guidage explicite, Atlas qui déplace la caméra ou l’appareil. |
| P1 | Je joue une mission et je la termine ou l’abandonne. | Scène à briefing, mission avion à objectifs, campagne spatiale verrouillée ou ouverte, création/lien, co-op avec changement de rôle. Réussite, échec, abandon et relance. |
| P1 | Je reviens après avoir sauvegardé ou perdu mon appareil. | Vol restaurable, sauvegarde nommant une leçon ou mission, point de reprise solo et remise en jeu en salle, données anciennes ou indisponibles. |
| P1 | Je regarde le trafic réel ou une scène lointaine et je retourne à un vol. | Disponibilité du trafic, lancer ou annuler la recherche d’un aéroport, départ du mode observation vers la même scène ou vers un nouveau vol. |

## Outils pour prendre la place du joueur

### Carnet de parcours intégré, activable à la demande

Prolonger les diagnostics de session et le harnais existant avec des événements applicatifs légers. Chaque événement porte un horodatage, la surface et l’action, son origine, un identifiant de demande, le contexte avant/après, la cause d’attente ou de refus et l’état visible attendu. Les instantanés disent séparément **qui a la main**, **ce qui tient le temps** et **où mène Retour**. Le rapport permet de suivre le trajet depuis le titre jusqu’à l’état atteint et d’exporter une trace courte. Par défaut, garder des identifiants fonctionnels et des codes de motif, sans texte TARS saisi, code de salle, mot de passe ni contenu de sauvegarde.

Exemple de trace fictive, proposée pour un départ dont la recherche est annulée.

```text
09:41:08.112  titre       Demande A        Aéroport à résoudre
09:41:10.237  chargement  Annulation A     Retour à la fiche · focus sur Aéroport
09:41:11.094  titre       Demande B        Départ sur piste · F-35B
09:41:11.840  données     Résultat A       Écarté · demande annulée
09:41:12.430  vol         Actif B          Vous pilotez · cockpit
```

### Joueur déterministe et observateur de l’interface

Le joueur déterministe part du titre, utilise clics et touches visibles, puis vérifie la destination, le focus et le geste suivant. Pour la manette et le tactile, passer par les adaptateurs du jeu puis vérifier des cas réels sur chaque famille de dispositif. Les préparations via `__bh` servent aux contrôles de domaines et au diagnostic. La réussite d’un parcours d’interface exige d’avoir exercé les points d’entrée du joueur. Pour chaque séquence, contrôler l’état attendu et les effets exclus, par exemple « fermer une carte ne change ni l’appareil ni le mode d’autopilote ». Caler les attentes sur des événements observables et motif d’attente plutôt que des délais arbitraires. [Automatisation du jeu](../../src/automation.ts), [routeur de menus](../../src/ui/menu/router.ts).

Un second outil reçoit une consigne métier et un profil, par exemple « Je débute, je cherche une leçon ILS guidée, puis je retourne au vol ». Il navigue à partir de l’écran, des textes et de la sémantique accessible. Il ignore les chemins internes pendant l’essai. À la fin seulement, le carnet révèle les décisions prises par le jeu. Les résultats utiles sont le taux de réalisation par profil, les hésitations, les retours arrière, les commandes déclenchées par erreur, les impasses et les messages mal compris. Conserver les étapes et la graine quand applicable. Un observateur humain vérifie les cas ambigus, les repères visuels et la sensation de contrôle.

Profils de départ. **Débutant clavier/souris**, **joueur manette qui connaît le vol**, **pilote au HOTAS avec bindings modifiés**, **spectateur invité sur tactile**, **joueur qui consulte TARS en parallèle**. Donner à chacun le même but lorsque celui-ci a du sens, puis comparer la retrouvabilité et les sorties. Ajouter des profils de retour de joueur avec une ancienne sauvegarde et de joueur hors ligne pour la disponibilité.

### Explorateur de transitions et couverture lisible

Construire des séquences guidées par les états atteignables et les règles de disponibilité. Rejouer les échecs avec une graine ou une suite d’événements, et réduire la suite à son cas minimal. Conserver des assertions écrites séparément de la logique qui construit les menus. Si les deux lisent une propriété identique du même code sans oracle indépendant, un bouton manquant peut être absent aussi du contrôle. Exemple d’oracle indépendant. Le scénario d’initiation exige de trouver « TARS vous passe les commandes » avant de vérifier le passage de relais dans le contexte métier.

Le rapport énumère **états atteignables**, **transitions exercées**, **actions refusées vérifiées**, **classes de départ**, **paires et triplets choisis**, **entrées joueur** et **exceptions déclarées**. Une case indique « contrat testé », « observé en jeu » ou « à vérifier », avec son environnement. Les séquences instantanées en TypeScript servent de boucle courte. Les e2e existants servent de preuve web représentative et peuvent accueillir une petite suite dédiée aux parcours de menu et de reprise. L’outil d’exploration visuelle sert à la recherche de frictions.

Un nouveau contrôle doit repérer un défaut injecté et reproduire une exécution saine à l’identique. Pour le départ GPU ou scène, injecter par exemple un résultat de génération périmée après annulation, puis retirer l’injection. Les résultats partent dès l’origine avec leur niveau de preuve. Une couverture complète d’un graphe borné ne fait pas une promesse sur les pilotes graphiques, les données distantes, le matériel et toutes les séquences physiques.

## Place de Lean

Lean devient intéressant après avoir stabilisé une règle qui doit tenir pour toute séquence admissible. Exemple. Pour toute suite d’événements, seules les générations actives peuvent publier un départ, y compris après des annulations et des complétions répétées. Pour le catalogue, les refus et les transitions finies, un explorateur TypeScript donne d’abord un retour direct sur le code et un scénario rejouable. Pour une preuve Lean, définir la correspondance avec le jeu réel et continuer à observer les entrées et sorties visibles. [Analyse Lean précédente](../ANALYSE-LEAN-VERIFICATION-PARCOURS-2026-12-05.md).

Critères d’acceptation du premier lot. Les parcours couverts ont une entrée et un retour visibles. Tous les départs de la tranche produisent un résultat explicite. Les départs annulés ne publient aucun nouvel état. La carte et la roue respectent l’autorité du poste. Chaque variante générée fournit une trace reproductible. Les joueurs pilotes peuvent expliquer qui a la main et comment revenir au poste à la fin de chaque transition observée.
