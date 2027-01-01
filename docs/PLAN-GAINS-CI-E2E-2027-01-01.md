# Refonte de la vérification du jeu · exécution et gains par lot

**1er janvier 2027, UTC · Plan chiffré, aucune mise en service.** Un seul programme de travail avec le [plan d'architecture de l'orchestrateur](PLAN-ORCHESTRATEUR-E2E.md). Celui-ci définit les interfaces. Le présent volet précise les livraisons, l'ordre de bascule, les risques et les calculs. Référence du jeu `8aed30d42`, dossier des serveurs `fe3cc3a`. Sources de départ et limites de collecte dans [l'audit CI et E2E](AUDIT-CI-E2E-2027-01-01.md) et [l'analyse des processus](ANALYSE-PROCESS-DEV-2027-01-01.md). Les décisions ci-dessous actualisent les recommandations antérieures.

## 1. Décisions et résultat recherché

Sam a validé le 1er janvier dans CI et E2E plus efficaces les quatre orientations suivantes.

1. Ranger les E2E dormants, tous conservés, retrouvables et relançables.
2. Protéger `main` et fusionner automatiquement les branches qui satisfont les contrôles requis.
3. Mesurer la vitesse lorsqu'un calcul lourd est touché et le cumul chaque semaine.
4. Chaque jour, muter les domaines modifiés. Une fois par semaine, exécuter la totalité, planchers conservés.

**Le premier lot à lancer est OR0, avec CI1 en parallèle.** OR0 évite de perdre un créneau avant le premier dessin. CI1 exploite les données déjà disponibles. Le chantier suivant est le reçu OR1. Il donne à l'orchestrateur une heure de demande fiable, une identité de contenu et une issue exploitable. L'activation de l'ordonnanceur attend ces données.

Ce plan ne modifie ni les droits GitHub, ni les réservations, ni les serveurs. Au relevé, le mini est réservé à un autre projet de Sam, trois sessions utilisent le MacBook. Avant tout déploiement futur dans la file partagée, prévenir la coordination et attendre la fin du propriétaire actif. La libération du mini ne vaut pas autorisation de l'utiliser automatiquement. Aucun lancement automatique de nuit sur les Macs. Les serveurs de production et de secours sont exclus du labo. Le cloud exige l'accord de Sam pour chaque démarrage, avec objectif, durée et plafond. Aucun nouvel abonnement ni achat n'est requis.

### Trois résultats à suivre séparément

- **Temps de décision.** De la demande jusqu'au premier résultat qui permet d'agir, attente des ressources et collecte incluses. Rendre un défaut compréhensible dès sa découverte même si la suite continue.
- **Temps de publication.** De la PR prête au contrôle requis, puis à l'artefact réellement servi. Mesurer aussi la fin de la preuve complète. Une PR qui attend qu'une autre fusionne reste dans le délai.
- **Capacité libérée.** Secondes occupées sur les Macs et heures cumulées des machines CI. Une heure-machine en parallèle ne rend pas une heure à Sam. La baisse des relances n'est utile que si la qualité des décisions reste intacte.

## 2. Estimations des quinze lots

Les fourchettes sont des hypothèses de planification. **Rejeu** signifie qu'un calcul a été fait sur des durées archivées. **Scénario** signifie que le taux de récupération est supposé, avec son calcul ci-dessous. **Plafond** désigne l'exposition maximale identifiée. Une économie nulle est possible pour chaque scénario. Les preuves et critères ci-dessous sont à réaliser pendant l'implémentation.

| Lot | Unité de comparaison | Gain envisageable | Solidité |
|---|---|---|---|
| OR0 · File et délais | Incident du 1er janvier, 160 min de créneaux | **30 à 45 min** si le même incident se reproduit. Zéro en journée sans incident | Scénario, plafond de 46 min |
| OR1 · Reçu et verdict | 1 552 couples lancement–fichier | **601 à 668 fins explicites** si 90–100 % des lancements directs sans fin sont migrés | Cause observée, nombre de vrais verdicts incertain |
| OR2 · Fiches | 153 noms observés par le lanceur | **Aucune minute directe budgétée**. Éviter la revue initiale de 881 fichiers, commencer par les cas actifs | Inventaire à rapprocher |
| OR3 · Précontrôle | 7 h 04 de fichiers rouges, 28 déc.–1er janv. | **21 à 64 min brutes** si 5 à 15 % du temps rouge restant est évitable | Scénario faible, coût du contrôle à déduire |
| OR4 · Ordonnancement | p90 des 117 travaux courts dans le modèle à un GPU | **2 à 229 s** selon la connaissance des durées. **0 s retenue** pour la mise en commun de deux GPU | Sensibilité, pas une prévision |
| OR5 · Page et reprise | Série de 94 verdicts near-sea | **10 à 34 min** de préparation évitée pour une série comparable | Scénario, disponibilité réelle à mesurer |
| OR6 · Mesures | 37 h de sondes et mesures en deux semaines | **3 h 42 à 9 h 15 brutes** si 10 à 25 % des passages deviennent inutiles | Scénario faible, retrancher le contrôle hebdomadaire et les A/A supplémentaires |
| OR7 · Sélection et rangement | 478 dormants historiques | **436 candidats restants au plus**, 42 réactivés à examiner. **0 min de CI créditée** | Relevé de noms, pas une preuve de redondance |
| OR8 · Tableau et alertes | 690 commandes contenant sleep dans les trois fils | **345 à 518 commandes** en moins si la moitié à trois quarts sont remplacées | Scénario, commun à OR1 |
| CI1 · Répartition | 12 Pages vertes sans relance | **3 min 13 s** médianes simulées par publication. Budget prudent **1 à 3 min** | Rejeu, confiance moyenne |
| CI2 · PR et protection | 66 passages de Pages | Jusqu'à **8 échecs détectés avant intégration**. **0 min de vitesse créditée**, surcoût possible | Bénéfice de qualité, coût de réintégration à suivre |
| CI3 · Preuve commune | 60 paires Pages et Proofs | **15 à 24 h-machine** dans cette fenêtre. **0 min garantie** sur la publication | Scénario pondéré, enveloppe d'environ 30 h |
| CI4 · Publication conditionnelle | 57 intervalles entre versions vertes | **3 à 5 min par diffusion évitée**, 2 candidats évidents, 9 à instruire au total | Plafond sur les deux cas, avant coût du manifeste |
| CI5 · Mutation | Une semaine à charge constante | **38 à 115 h-machine par semaine** si les jours ciblés coûtent 75 à 25 % d'une campagne complète | Scénario paramétrique, dépend des domaines |
| DOC1 · Fiches documentaires | 70 mentions de conflits du journal en cinq jours | **35 à 56 mentions évitées** pour 50 à 80 % de réduction | Scénario faible, pas 70 conflits indépendants |

**Lecture d'ensemble.** Il n'y a pas de somme valable des quinze lignes. OR0, OR3, OR5 et OR6 peuvent porter sur la même prise. OR1 et OR8 suppriment la même surveillance. CI3 libère surtout du calcul de fond. Pour rendre un bilan, associer une seule cause d'économie par phase du reçu et déduire les coûts nouveaux. Les objectifs de 12 min de publication et de 5 min de p90 d'attente restent des ambitions. Le rejeu CI1 aboutit à **14 min 10 s** et le modèle OR4 le plus informé à **8 min 40 s** pour des charges particulières.

## 3. Ordre d'exécution

| Étape | Travail du harnais | Travail CI et documentation en parallèle | Passage à la suite |
|---|---|---|---|
| A · Éliminer les blocages | OR0, conserver les lanceurs actuels | CI1 en observation, relever les réglages GitHub pour CI2 | Un seul détenteur, délai correct et table de coût traçable |
| B · Rendre les lancements observables | OR1 puis OR2 | CI5, préparer les statuts CI2 et l'identité des preuves CI3 | Reçus et besoins lisibles sur les entrées réelles |
| C · Vérifier avant réservation | OR3, refus certains et alertes | CI2 en mode non bloquant sur une branche, CI3 en double lecture, CI4 calcule sans sauter de publication | Les défauts historiques choisis sont visibles, aucune exclusion silencieuse |
| D · Choisir la machine | OR4 en observation pendant au moins 40 h de charge autorisée | Activer CI2 après essai du chemin complet de fusion et CI3 après équivalence, puis CI4 | Retours, incidents et contre-exemples examinés |
| E · Réduire les reprises | OR5 puis OR6, premiers écrans OR8 | DOC1 par type de document | Comparaisons propres et prises reprenables |
| F · Généraliser | OR7 puis OR8, retrait des anciens chemins validés | Bilan de la première semaine complète, documentation définitive | Couverture, planchers et fraîcheur confirmés |

Les étapes décrivent des dépendances. Les 40 h sont de la charge réelle accumulée au fil des travaux. Aucune campagne artificielle pour les remplir. Une seule évolution active du harnais partagé à la fois. Si une étape est retardée, conserver le comportement sûr précédent pour les autres équipes.

## 4. Orchestrateur et harnais

### OR0 · Ne plus perdre la place acquise

- **Livrer.** Vérifier l'arrivée de `562eba058` dans la version utilisée de `scripts/lib/chrome-lock.ts`. Intégrer le même comportement à `scripts/lab-run.ts`, au lanceur E2E et à la copie installée de file-labo. Afficher la version de chaque composant avant attribution. Une variable d'environnement seule ne confère pas le verrou. Seul un descendant vivant du titulaire peut en bénéficier.
- **Délai.** Prendre la réservation avant de démarrer le processus dont Bun mesure le temps. Distinguer limite de file, calme, préparation, exécution et rapatriement. Si quelqu'un appelle Bun directement hors du lanceur, signaler immédiatement l'absence de réservation pour un test GPU au lieu de le laisser expirer en silence.
- **Répétition.** Bloquer la relance automatique d'un même rouge avec les mêmes entrées. Autoriser une nouvelle hypothèse explicitée, les répétitions A/A ou A/B prévues et une seule reprise de panne transitoire reconnue. Enregistrer séparément SHA complet, état modifié et manifeste du contenu, y compris les fichiers non suivis envoyés.
- **Vérifier.** Injecter un parent qui détient déjà le verrou, un parent mort, un étranger, une annulation et une attente supérieure à 420 s sur horloge simulée. La charge saine démarre avec son délai entier. Modifier un fichier sans changer sa taille doit invalider la copie. Si le propriétaire est incertain, suspendre toute nouvelle réservation et conserver le verrou physique.
- **Calcul.** 46 min sans production × 65 à 98 %, arrondies. Les 96 min de créneaux rouges contenaient des prises utiles. Aucun gain journalier récurrent déduit de cet incident.

### OR1 · Un reçu jusqu'à la preuve utilisable

Étendre `scripts/e2e.ts`, `scripts/lib/e2e-journal.ts`, la télémétrie, le runner et `scripts/dashboard/runs.ts`. Identifiant durable de demande, enfant par tentative ou prise, identifiant du job distant, contenu et version du harnais, options effectives, liste demandée et réellement exécutée, budgets, machine, profil et données. Dater les phases du [contrat des reçus](PLAN-ORCHESTRATEUR-E2E.md#6-le-reçu-et-des-verdicts-qui-disent-vrai). Les durées locales utilisent une horloge monotone. Les horodatages UTC servent au rapprochement entre machines.

Le superviseur écrit la fin même si le fils ne répond plus. Après redémarrage, rapprocher les jobs encore actifs avant de conclure à une interruption. L'échec du transfert garde l'issue de l'exécution mais marque la livraison incomplète. Ne jamais présenter comme validé un cas attendu manquant. Distinguer condition préalable et assertion sur le jeu. Un rendu qui ne devient jamais prêt est un défaut produit si la disponibilité est précisément le sujet.

**Gain et preuve.** Sur 1 552 couples lancement–fichier, 864 verdicts, trois entrées sans cas, une entrée ignorée et 684 débuts seuls, dont 668 en lancement direct et 16 autres à diagnostiquer. À 90–100 % de migration, 601 à 668 fins explicites supplémentaires. Sur le mini, 146 résultats déjà rapprochables, dont 117 verts, illustrent l'intérêt. Objectif final de 100 % de reçus terminaux, les interruptions restent des interruptions. Simuler une coupure après le test avant copie ainsi que deux notifications concurrentes. Un seul réveil final. En repli, garder le journal existant et le reçu en observation.

### OR2 · Déclarer ce que l'essai exige

Lire statiquement le littéral `lab({...})` de la [fiche de besoins](PLAN-ORCHESTRATEUR-E2E.md#2-la-fiche--ce-que-le-test-déclare). Garder séparés le genre de travail, son rôle dans la preuve et sa priorité. Pour une vue, préciser unités, repère, date, hauteur géodésique WGS84 ou hauteur au-dessus du sol, conditions d'éclairage et données requises. Une obligation matérielle filtre les destinations. Un cache chaud est une préférence sauf si l'expérience le demande.

Les 153 noms du lanceur incluent des cas temporaires ou renommés. Parmi les 864 verdicts, 152 noms distincts, dont 137 correspondent à un fichier de la référence. Rapprocher chemin, nom et empreinte, expliquer les absences et revoir en premier les cas actifs. Pour chaque lancement externe sans fiche, conserver l'exclusivité et la politique d'accès. Une ressource non déclarée détectée en cours de route suspend la confiance accordée à la fiche. Une demande IGN non autorisée doit être bloquée avant la requête.

**Critère.** Les 153 entrées ont une fiche relue ou un motif vérifiable de sortie du périmètre. Un essai avec mauvaise machine ou ressource cachée ne passe pas. Le cas sain conserve son verdict. Aucun gain autonome de durée.

### OR3 · Écarter les essais impossibles et les mauvaises mesures

1. Contrôler sans navigateur la liste de cas, les imports, l'API utilisée, le code effectivement préparé, les outils de sortie et les options transmises à distance. Un défaut de transfert ne devient pas un défaut du jeu.
2. Pour les vues, calculer Soleil, projection, intersection du relief et champ de la cible. Tester la sonde elle-même sur une géométrie connue. Exemple du Golden Gate le 1er janvier, le ciel compté comme manque dans les câbles. Vérifier le masque projeté et la portion visible à chaque pose, y compris en mouvement. Un câble continu donne zéro trou dans le segment observé et une rupture injectée est localisée. Une vue sans segment observable est une précondition invalide.
3. Vérifier les données du cache sans les télécharger, les coûts de préparation et le temps disponible par prise. Un cache absent peut être le sujet du test. Une information incertaine produit un avertissement. Refus uniquement sur contradiction certaine. Un vol continu trop long est replanifié en entier.
4. Réutiliser les contrôles CPU pour une même empreinte. Imputer le précontrôle à la durée jusqu'à décision et mesurer son coût propre. Un contrôle de trois secondes répété 864 fois mobiliserait déjà 43 min de traitement. Un contrôle cher doit être sélectif.

**Calcul.** 25 433 s rouges × 5–15 % donnent 21–64 min brutes. Écarter les incidents déjà comptés dans OR0. Ne pas appliquer directement une proportion de causes aux durées. Commencer en simple avis. Revenir aux avis dès qu'un témoin sain est rejeté.

### OR4 · Décider selon les besoins et la politique

Une fonction pure produit une décision rejouable à partir des besoins, de l'état des ressources et des réservations. Le service local Bun et SQLite arbitre, chaque agent de machine confirme la réservation. Un bail porte un numéro de génération. Une réponse d'une ancienne génération ne peut ni publier le résultat courant ni libérer le nouveau propriétaire.

| Demande | Décision attendue | Si la machine ou les données manquent |
|---|---|---|
| Loi de pilotage sans page | CPU isolé ou CI, sans réservation GPU | Attendre une place CPU, ne pas occuper une fenêtre de mesure |
| Menu ou vol réel | Mac éligible avec un Chrome de test exclusif | Expliquer la réservation et afficher une estimation |
| Littoral en image | Site, lumière, tuiles et machine compatibles, une vue à la fois si indépendantes | Refuser une contradiction certaine, sinon rendre l'incertitude visible |
| Mesure soutenue M1 Max | MacBook seul, profil nommé, situation thermique prescrite, paire indivisible | Reporter, sans substitution de machine |
| Film SOHO | Prise disponible avant le prochain créneau protégé, reprise à une frontière déclarée | Garder les prises terminées et céder la place |
| Cas Linux/Vulkan | Machine compatible explicitement autorisée | Bloqué si cloud fermé, aucun allumage automatique |

Filtrer les interdictions avant de classer. Entre candidats admissibles, priorité puis âge. Estimer la fin avec la file déjà réservée, le transfert, la préparation, le p90 d'exécution et le rapatriement. Un seul Chrome de test par Mac et une seule charge IGN pour l'ensemble du labo. Un seul travail par campagne visible devant les autres. Deux courts au plus peuvent dépasser un long, jamais après dix minutes d'attente du plus ancien. Réévaluer les réservations à chaque changement de politique. Si le maître disparaît, vérifier l'arrêt effectif des enfants avant toute réattribution. En cas de partition réseau, ne pas recréer le jeton IGN à l'aveugle.

**Coût de la destination.** Une disponibilité distante n'est utile que si la fin estimée est avancée après copie, démarrage, chauffe et retour des résultats. Les problèmes Linux/L4 documentés dans [l'audit](AUDIT-CI-E2E-2027-01-01.md) justifient un profil de compatibilité propre, une sauvegarde de test isolée et la vérification de l'arrêt de la machine après usage autorisé. Aucun gain compté sur un parc supplémentaire. Dans le rejeu de l'autre session, le bénéfice apparent du deuxième GPU disparaît en ajoutant la charge du MacBook. Les heures de demande d'origine sur ce poste sont incomplètes.

**Estimation spécifique.** Sur 222 arrivées archivées du mini, un GPU, passage de relais fixé à 0,5 s, mêmes durées et aucune préemption, le p90 d'attente des 117 travaux de deux minutes au plus vaut 749 s en ordre d'arrivée simulé. Avec une prédiction par préfixe du nom, après deux observations au moins et médiane historique ≤ 120 s, il vaut 747 s. Avec connaissance parfaite des durées, 520 s. Le §10 du plan d'architecture indique 747 et 502 s dans son propre rejeu. Garder les deux résultats comme sensibilités séparées. Ici les longs conservent 2 699 s au p90, leur médiane passe de 193 à 282 s dans le dernier cas. Le modèle ne reproduit pas les 1 554 s réelles des courts. Ces scénarios testent seulement la priorité aux courts. Ils ne mesurent ni le choix entre machines ni les effets des fenêtres réservées.

**Bascule.** Après 40 h de charge réelle en observation, comparer dossiers équivalents, par classe et machine, avec heure de demande et réservations connues. Activer progressivement si le p90 des courts baisse d'au moins 30 %, celui des longs augmente d'au plus 10 %, sans famine ni défaut de qualité. Sinon rester sur l'ordre d'arrivée et examiner l'erreur de durée. Prouver les neuf invariants de l'architecture sur horloge simulée, ajouter les témoins d'une réponse tardive et d'un changement de politique. Inscrire explorateur, mutation et preuves selon les règles du dépôt.

### OR5 · Réutiliser la préparation et reprendre une série interrompue

1. Étendre `scripts/lib/manifest.ts` avec une empreinte des octets transmis, y compris les ajouts non suivis, le filtre et les outils. Une modification de même taille invalide la copie. Construire une fois par empreinte. Les sorties et profils restent isolés par tentative. Vérifier l'intégrité avant réemploi, purger par quota en épargnant les travaux actifs.
2. Pour chercher un cadrage, louer une page chaude limitée dans le temps, libérée dès qu'un envoi attend. Réinitialiser monde, horloge, pose, réglages, aléa et services. Invalider les ressources après changement de shader, de données ou de version. **Aucune preuve finale sur la page de recherche.** Redémarrer à neuf pour juger et pour toute mesure de démarrage.
3. Enregistrer chaque prise achevée avec son empreinte et son contrôle de lisibilité, puis assembler hors GPU. Reprendre uniquement les prises indépendantes. Si la caméra ou les réglages ont changé, recalculer les prises touchées. Garder ensemble un vol continu et une paire de mesure.
4. Comparer à un départ neuf, à données et horloge identiques. Une image manquante, un état résiduel, un décalage temporel ou une divergence de verdict désactive le réemploi concerné. Une panne de montage ne relance pas le vol.

**Calcul.** Le relevé du MacBook donne 33 s médianes avant première image sur 1 359 enregistrements et 58 s pour `near-sea`. Dans le journal récent, 94 verdicts de cette famille représentent 12 288 s, dont 81 sur copie modifiée. À 25–50 % de prises de recherche éligibles et 25–43 s récupérées par prise, 94 × part × durée donne 10–34 min. Les 58 s comprennent la mise en scène, qui reste en partie nécessaire. Mesurer séparément la copie, la première image **utile** et la validation finale. Ne compter que les prises qui subsistent après OR3.

### OR6 · Mesurer une régression perceptible et le cumul

- Cartographier avec [GRAPHICS-PIPELINE](GRAPHICS-PIPELINE.md) les passes, noyaux, streaming, boucles CPU et allocations à coût élevé. Inclure les modifications indirectes des données, profils ou fréquences d'appel. Une modification incertaine appelle une revue. Une correction de texte garde ses contrôles fonctionnels sans A/B de cadence.
- Avant chaque comparaison, écrire le coût du poste, la limite de gain, la scène et l'écart minimal utile. Garder même machine, fenêtre, résolution interne et de sortie, contenu, qualité effective, cache et état thermique. Distinguer une répétition déterministe d'une session de jeu soutenue.
- Un seul protocole par famille. A/A de référence, défaut injecté de trois fois le bruit, ordre A/B puis B/A, répétitions et règle d'arrêt fixées d'avance. Rapporter l'intervalle de l'écart, les temps d'image et à-coups, les complétions GPU, la présentation si observable, mémoire et fraîcheur des instruments. Un effet compatible avec le bruit reste non concluant. Ne jamais répéter jusqu'à obtenir le signe désiré.
- Chaque semaine en créneau de jour autorisé, comparer J0 au dernier point accepté et conserver une référence longue. Si le cumul dérive, rechercher le premier changement responsable par dichotomie. À défaut de créneau, signaler le retard avec sa date. Cibles maintenues, 60 images réelles/s sur M1 Max et 30 régulières avec plancher 24 sur le mini, chacune dans son profil. Pas de remplacement par un GPU cloud.

**Calcul.** Sur 37 h de sondes et d'A/B en deux semaines, supprimer 10–25 % des passages donne 3 h 42 à 9 h 15 brutes. Si les deux bilans hebdomadaires ajoutent ensemble deux heures, le solde serait de 1 h 42 à 7 h 15 avant surcoût des témoins. Mesurer le solde réellement occupé. Si la sonde manque le défaut ou trouve un écart sur le témoin nul, revenir à l'instrument validé et marquer la série invalide.

### OR7 · Choisir les essais et garder une bibliothèque complète

**Sélection.** Rapprocher `scripts/proof-impact.ts`, les graphes, `scripts/e2e-taxonomy.ts`, les parcours et le champ `couvre`. Partir du dernier contenu effectivement prouvé. Élargir aux consommateurs, configurations, assets et dépendances transverses. Afficher pour chaque cas le risque couvert ou la raison de son exclusion. Un chemin inconnu élargit la sélection ou impose une revue. Distinguer la preuve du comportement, le contrat de page, le trajet joueur, la sonde et l'outil média. Conserver les obligations de fin de jalon et les contrats de page. Le socle d'environ 30 est une proposition à construire par couverture des défauts. Il ne devient pas une campagne à chaque push.

**Rangement.** Le [tri antérieur](progress/verification/tri-e2e.md) donnait 379 + 39 + 34 + 26 = 478 entrées dormantes. Depuis le 28 décembre, 42 noms sont réapparus, dont `drone-room` et `obc`. On retrouve 111 verts, 27 rouges et quatre débuts seuls, avec 41 noms jugés et `gis-flight` seulement commencé. Ces cas ont occupé environ 3 h 44 de verdicts. Les sortir du lot automatique de rangement. **436 candidats au plus** restent à relire.

**Bascule.** Commencer par une vue du registre qui distingue actif, spécialisé, à réparer et conservé. Pour toute sortie du socle, identifier le défaut, son remplaçant et le moyen de relancer l'original. Conserver les noms et chemins acceptés, notamment par `scripts/push-tests.ts` et les outils distants. Rejouer la sélection sur les changements historiques à partir de leur état antérieur. Elle doit retrouver le témoin de chaque défaut connu, y compris hors ligne, géodésie, navette et caméra. Une divergence élargit le choix. Deux verdicts opposés conservent les deux traces. Retirer un cas instable obligatoire du chemin bloquant exige d'abord une preuve équivalente, un responsable et une échéance. Aucun passage vert par simple mise à l'écart.

### OR8 · Une commande suivie, une notification, un tableau commun

Utiliser `scripts/dashboard/lab.ts` et `scripts/dashboard/runs.ts`. Sur chaque ligne, afficher propriétaire, question, attente expliquée, heure probable sous forme de plage médiane–p90, phase, dernière progression, résultat, artefacts et coût. Pour une estimation fragile, afficher le nombre de cas disponibles. La pause empêche les nouveaux départs, respecte une prise indivisible et indique à quel moment le poste sera rendu.

Le demandeur retrouve le même identifiant via `demande`, `pourquoi`, `attends`, `etat`, `annule` ou le tableau. La clôture porte un identifiant unique, y compris après reconnexion. Afficher la première cause exploitable avec son contexte et le lien vers le journal complet. Ne pas couper la sortie de référence avec `tail`. Les attentes sans action sont prises en charge par le superviseur.

**Calcul.** 690 commandes avec attente numérique parmi 5 504 commandes relevées dans les trois fils. À 50–75 % de remplacement, 345–518 commandes évitées avec OR1. Certaines attendent d'autres ressources et les durées se recouvrent. Aucun équivalent en heures humaines. Vérifier une déconnexion, une reprise depuis un autre terminal et l'absence de doublon final. En repli, garder le tableau actuel et le reçu consultable.

## 5. Intégration continue et publication

### CI1 · Distribuer les mêmes cas selon leur durée récente

**Livraison.** Étendre `scripts/test-parts.ts` et son apprentissage JUnit. Établir la liste des cas et des groupes insécables avant répartition. Mesurer la durée du processus et les ressources des explorateurs qui lancent eux-mêmes des processus. Isoler les nouveaux explorateurs dès le premier passage. Récupérer les noms inconnus dans une partition explicite. Mettre à jour la table hors du flux de push, par environnement et version de Bun. Un groupe dépassant sa prévision déclenche le recalcul. Les huit jobs lisent le même manifeste. Conserver le mode parallèle de la CI.

**Rejeu chronologique.** 2 619 XML, 13 publications vertes en première tentative entre le 30 décembre et le 1er janvier. Le [premier passage](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52830893620) alimente l'historique, les douze suivants servent à l'évaluation. Le calcul conserve les groupes observés, chaque XML représentant un processus. Pour le départ, table du 28 décembre, inconnus à 0,5 s comme dans l'existant. Pour les passages suivants, utiliser uniquement les durées antérieures. Groupe d'un fichier avec les mêmes cas dans le même ordre, reprendre la dernière durée du processus. Sinon sommer les poids des fichiers, actualisés à partir des cas JUnit.

1. Reconstituer l'ancien ordre par indice du processus dans chaque partition, quatre places par machine. Comparer la fin estimée à celle observée. Erreur absolue médiane de 10 s et maximale de 11 s sur cette série.
2. Trier les groupes par coût prédit décroissant, affecter chacun à la moins chargée des huit machines. Compter triple le poids de `flight-explore` dans cette attribution pour approcher sa concurrence interne. Dans chaque machine, démarrer le plus long prédit sur la première place libre. Calculer ensuite les fins avec les durées réelles archivées.
3. Conserver par machine le délai observé hors étape de test, la fin de `main` et la durée de la publication aval. Soustraire au workflow réel la différence entre les deux fins simulées du dernier contrôle requis. Cela explique le zéro quand un autre contrôle domine.

**Résultat.** Médiane de 1 043 à 850 s, p90 de 1 269 à 1 031 s, gain cumulé de 2 126 s sur douze, onze améliorations et un résultat inchangé. Quantiles au rang supérieur. Détail en annexe. Le modèle connaît les groupes après coup, ignore les effets de voisinage et exclut les pannes. La faible erreur sur l'ordre ancien ne valide pas le nouveau. **Budget de 1 à 3 min** par publication comparable. Une partie du reste est incompressible sans travailler sur les explorateurs les plus longs.

**Bascule.** D'abord produire les deux manifestes sans exécuter deux fois. Comparer les multisets de cas, ignorés, filtres et graines. Injecter une omission et un doublon. Une fois l'équivalence établie, évaluer sur 20 publications ordinaires comparables, groupées par volume d'exploration. Chercher au moins une minute de gain médian, aucune détérioration du p90 ni hausse des rouges intermittents. En cas d'écart revenir à la répartition existante.

### CI2 · Protéger la branche sans doubler la CI

Au relevé, dépôt public personnel, `main` non protégée, aucune règle retournée, fusion automatique désactivée. GitHub documente les [contrôles de branche](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) et [l'activation de la fusion automatique](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-auto-merge-for-pull-requests-in-your-repository). La [file de fusion native](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue) est destinée aux dépôts d'organisation. Prévoir ici une intégration à la fois, sans dépendance à cette fonction.

1. Séparer vérification de PR et publication privilégiée. Aucun secret de déploiement, accès au labo ou exécution sur les Macs pour une contribution non fiable. Le flux de déploiement utilise son propre code approuvé. Conserver les permissions minimales.
2. Introduire un statut final stable, toujours produit, qui vérifie la liste de preuves requises, leur origine et leur réussite explicite. Un job sauté, absent, annulé ou périmé ne peut autoriser une fusion par accident. Respecter les unitaires et explorateurs touchés, les contrôles statiques et le traitement prioritaire d'un rouge existant. Les preuves complémentaires restent suivies à part.
3. Essayer sur branche dédiée avant protection. Vérifier une PR verte, une rouge, une base dépassée et deux PR concurrentes. Puis exiger la PR à jour, les contrôles nommés, empêcher les écritures directes ordinaires et activer la fusion automatique pour chaque PR éligible. Si la base avance, recalculer la preuve du résultat intégré.
4. Après fusion, vérifier l'équivalence de l'arbre et des autres entrées selon CI3. Rejouer tout ce qui en dépend si le SHA, les versions ou la provenance changent la preuve. Toujours produire les métadonnées du commit servi. En repli, couper la fusion automatique et conserver l'exigence des contrôles.

**Économie.** Huit Pages rouges sur 66 auraient au mieux été détectées avant intégration, sous réserve de reproductibilité. Sept épisodes entre fin rouge et prochain vert couvrent 14 494 s, soit 4 h 01 min 34 s d'exposition. Ce délai inclut la correction et les intervalles sans travail. Cinq départs ont précédé la fin d'un précédent. La sérialisation peut donc coûter du temps. Dupliquer naïvement un Pages entier représente environ 78 min-machine médianes par passage, publication comprise. Mesurer de la PR prête à la mise en ligne, réintégrations comprises. Aucun gain direct inscrit.

### CI3 · Calculer une preuve commune pour Pages et Proofs

Sur 60 paires au même SHA, 1 874 occurrences de fichiers sur 2 958 sont planifiées des deux côtés. Exemple intégral, [Pages](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52890400655) et [Proofs](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52890400721) à `38214683e` partagent les mêmes 396 cas. Les 14 replis complets représentent à eux seuls 37 200 s de jobs Proofs, démarrage compris. Cette exposition de 10 h 20 fait partie de l'enveloppe ci-dessous.

**Conception.** Un plan de preuve par arbre intégré. `scripts/gate.ts` détermine ce qui doit finir avant publication à partir de la base réellement déployée. Unitaire et explorateurs requis ont la priorité. L'autre partition couvre le complément pour Proofs. Le statut de publication attend la première, le statut de preuve complète attend les deux. L'annulation d'un consommateur ne détruit pas les résultats dont l'autre dépend. Une panne relance uniquement la partition manquante si l'identité est intacte.

**Identité.** Lier l'attestation à l'arbre, à la base de comparaison, aux dépendances, au code de preuve, aux gardes, à la liste de cas, versions, graines et plateforme. Lier aussi le workflow de confiance et sa version, le producteur, le run et sa tentative. Vérifier la provenance et le contenu avant consommation. Refuser un artefact fourni par la PR elle-même comme source d'autorité. Ne rien réutiliser si un paramètre pertinent est inconnu. Préserver les répétitions intentionnelles de détection d'instabilité.

**Calcul.** Pour chaque SHA, estimer la part de la durée des explorateurs retenus dans la durée de tous les explorateurs du registre de ce SHA. Poids par fichier issus des 52 fichiers du [dernier Proofs](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/53140966703). Appliquer cette part aux secondes de jobs des étapes `test-parts` réellement utilisées par Proofs. Sur 147 957 s, environ 107 664 s seraient communes, soit 29,9 h-machine. À 50–80 % de récupération nette, **15–24 h-machine** dans la fenêtre du 28 décembre au 1er janvier. Projection rétrospective avec les poids d'une seule version. Les cas communs ont été vérifiés directement sur deux SHA seulement. Les jobs incomplets, les différences de parallélisme et la répartition des groupes peuvent modifier le résultat.

**Bascule.** Comparer les plans en observation sur trois formes de changement, aucun explorateur requis, sous-ensemble, totalité. Vérifier que l'union couvre exactement les cas demandés avec multiplicité. Une omission, un artefact périmé ou une interruption doit empêcher le vert concerné. Mesurer aussi la fin de Proofs. En repli, restaurer les deux exécutions indépendantes.

### CI4 · Publier uniquement ce qui a changé

Sur 58 publications vertes, neuf des 57 intervalles ne touchent que documents, tests, scripts ou journal. Deux candidats simples modifient seulement du Markdown et le journal, [b8727ee2a](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52363744901) et [a3af20ac8](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52764041733). Après le dernier contrôle, il restait respectivement 184 et 304 s. **8 min 08 s cumulées au maximum** sur ces deux cas, avant coût du manifeste. Les sept autres exigent une inspection.

1. Faire produire par `scripts/build-pages.ts` la liste exacte des entrées, y compris les pages de cours, images de `docs/progress`, PWA, workers, données, outils de construction et dépendances. Distinguer les entrées de Pages et celles de Rooms, leurs fichiers communs et leurs dernières versions servies.
2. Comparer à la dernière diffusion réussie de chaque cible. Vérifier ajouts, suppressions et renommages. Ne jamais exclure globalement `docs/**`. Un manifeste absent ou un consommateur inconnu oblige à publier. Un changement de preuve seul continue à déclencher les contrôles correspondants.
3. `version.json` et le service worker portent l'identité de la construction. Distinguer l'empreinte des entrées fonctionnelles des métadonnées de diffusion. Si la diffusion est évitée, conserver le SHA effectivement servi et consigner séparément le SHA vérifié équivalent. Si la politique exige une version par commit, maintenir la publication.
4. Comparer d'abord la prédiction aux sorties construites. Exiger zéro omission sur les témoins guide, image imbriquée, suppression, worker, Rooms et journal seul. Réactiver systématiquement la construction au premier écart.

### CI5 · Chaque jour les domaines modifiés, chaque semaine la totalité

Les quatre campagnes observées ont coûté 110,2 h-machine. Les deux dernières, [31 décembre](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52950577400) et [1er janvier](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/53128778453), sont vertes sur le **même SHA** `9d63554b8`, 89 397 et 94 398 s de jobs. Une campagne quotidienne à contenu et environnement inchangés peut donc être presque vide hors bilan hebdomadaire. Sur la dernière, `drone` et `aar-law` représentent 23 589 + 23 424 s, près de la moitié de la charge à eux deux sur 45 domaines. Le nombre de domaines est un mauvais indicateur de coût.

**Modèle.** Une campagne entière D vaut ici 25,53 h-machine en moyenne. La semaine de référence coûte 7D ≈ 178,7 h. Une complète remplace la ciblée du jour. Les six autres coûtent chacune une fraction moyenne f de D, mesurée en secondes de jobs, préparation et agrégation comprises. Économie hebdomadaire = 6 × (1 − f) × D.

| Part quotidienne f | Charge hebdomadaire proposée | Capacité libérée |
|---:|---:|---:|
| 25 % | 63,8 h | 114,9 h |
| 50 % | 102,1 h | 76,6 h |
| 75 % | 140,4 h | 38,3 h |
| 100 % | 178,7 h | 0 h |

- Dans `.github/workflows/mutation.yml` et `scripts/mutate.ts`, partir du dernier score **complet et valide de chaque domaine**. Inclure code, imports, gardes, explorateur et monde, configuration, outil de mutation et environnement. Toute empreinte nouvelle ou inconnue sélectionne le domaine entier. Un changement transversal incertain les sélectionne tous. `--base`, qui filtre des lignes, ne suffit pas.
- Vérifier d'abord que le code sans mutation tient. Partager cette vérification entre fragments compatibles. `--merge` exige chaque mutant attendu exactement une fois. Adapter `--night` et `--fetch` à la liste demandée et aux preuves antérieures inchangées. Afficher la date du score et distinguer inchangé, rejugé, manquant et périmé. Aucun ancien score ne sauve un échec.
- Maintenir le cliquet de chaque domaine, l'objectif de 90 % et les règles de hausse. Protéger la campagne complète contre l'annulation automatique par une ciblée. Signaler une semaine sans résultat complet et reprogrammer la partie manquante. Les nuits de mutation sont sur GitHub.
- Avant bascule, calculer chaque jour la sélection à côté des campagnes actuelles. Comparer à la première complète hebdomadaire et vérifier qu'une modification de garde ou d'aide partagée est bien détectée. Un domaine oublié ou un score reculé inexpliqué rétablit le quotidien intégral.

## 6. DOC1 · Éviter les conflits du journal et du registre

Sur cinq jours, les sorties de commande mentionnent 70 fois le journal en conflit, 16 fois le registre. La même fusion peut produire plusieurs lignes. Prendre comme hypothèse une réduction de 50 à 80 % des mentions du journal, soit 35 à 56. Commencer à compter les conflits **distincts** par intégration, la durée de résolution et la perte d'information avant d'estimer du temps humain.

1. Une fiche par lot avec identifiant unique, date UTC, domaine, contribution, références, sources, état de preuve, limites et suite. Une source par entrée de registre ou de catalogue. Conserver les liens stables et les anciennes entrées.
2. Générer les vues par tri déterministe, vérifier collisions, références et liens. Éviter que chaque branche réécrive le même fichier généré. Un seul intégrateur produit la vue publiée, avec une commande locale de consultation.
3. Tant que les consignes du dépôt n'ont pas migré, tenir les documents actuels. Comparer les vues sur l'historique, deux ajouts simultanés et une correction d'entrée ancienne. Migrer ensemble instructions, carte et lecteurs. En cas de perte, reprendre la rédaction directe avec les fiches conservées.

## 7. Quand considérer la refonte réussie

À chaque intégration, garder une fiche de décision avec la version, le périmètre, le nombre de demandes, les cas absents, le temps avant premier résultat, le temps avant preuve complète, les p50 et p90 par classe, les heures-machine, les reprises et la cause de chaque divergence. Comparer à charge, contenu et environnement comparables. Une durée sans dénominateur, un échantillon trop petit ou un profil qui change reste signalé comme incertain.

| Moment | Décision possible | Éléments à examiner |
|---|---|---|
| Première intégration OR0 et CI1 | Conserver les correctifs, laisser le tri en observation | Plus d'attente de son propre verrou, délai intact, mêmes cas prévus |
| Après 20 publications comparables | Accepter ou retirer la nouvelle répartition | Médiane, p90, rouges, reprises, couverture et coût total |
| Après 40 h de charge du labo | Autoriser ou différer OR4 par classe | Attente réelle et simulée, durée mal prédite, absence de famine, respect des réservations |
| Première semaine complète | Ajuster CI5 et OR6 | Domaines manqués, variation de score, charge quotidienne réelle, cumul J0 et disponibilité du créneau |
| Fin de jalon | Retirer les anciens chemins devenus inutiles | Exploration complète, graphes, contrats de page et parcours requis, témoins positifs et négatifs, historique accessible |

**Freins absolus.** Un défaut connu qui échappe à la nouvelle sélection, une preuve périmée acceptée, une machine interdite utilisée, une scène dégradée ou une régression de performance non expliquée suspend le lot concerné. Le retour arrière conserve les reçus et toutes les restrictions de ressources. La politique de sécurité reste applicable si l'orchestrateur est indisponible.

**Décisions restant à prendre lors de la mise en œuvre.** L'ordre OR0 et CI1 est recommandé. La date de démarrage et le droit d'utiliser le mini de jour à sa libération restent ouverts. Rien ne dépend de ce second accord pour commencer la fiabilisation, la collecte passive ou la CI.

## Annexe · Publications du rejeu CI1

Temps en secondes, de la création du workflow à la fin de son dernier job. Le gain est calculé par ligne. La médiane des écarts et l'écart des médianes coïncident ici au rang retenu. Les liens permettent de retrouver les jobs même après expiration des artefacts.

| Run Pages | XML | Observé | Répartition simulée | Gain simulé |
|---|---:|---:|---:|---:|
| [52837346497](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52837346497) | 221 | 1212 | 928 | 284 |
| [52841113816](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52841113816) | 165 | 960 | 726 | 234 |
| [52854563369](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52854563369) | 166 | 642 | 642 | 0 |
| [52863906053](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52863906053) | 221 | 968 | 839 | 129 |
| [52867850766](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52867850766) | 213 | 1135 | 889 | 246 |
| [52871503899](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52871503899) | 215 | 1410 | 1345 | 65 |
| [52877570527](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52877570527) | 214 | 1243 | 1031 | 212 |
| [52885482228](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52885482228) | 165 | 886 | 715 | 171 |
| [52887948327](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52887948327) | 214 | 1089 | 877 | 212 |
| [52890400655](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52890400655) | 221 | 1269 | 946 | 323 |
| [52893267065](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/52893267065) | 214 | 1043 | 850 | 193 |
| [53140966794](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/53140966794) | 175 | 905 | 848 | 57 |
