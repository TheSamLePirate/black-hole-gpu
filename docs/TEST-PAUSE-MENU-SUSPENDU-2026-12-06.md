# Test du menu Pause temporairement suspendu — 6 décembre 2026

**État : RÉSOLU (6 décembre 2026) — le test `tests/pause-menu.test.ts` a été réactivé avec la liste complète des 5 modes (`mode-foot`, `mode-plane`, `mode-ship`, `mode-airport`, `mode-free`), 4/4 PASS.**

## Pourquoi

La CI du commit [`4bf20b50f`](https://github.com/TheSamLePirate/black-hole-gpu/commit/4bf20b50fad21ef17fe6c80df46751316e043067#annotation_115113505731)
échoue dans `tests/pause-menu.test.ts`, test
`the drawers: their entries unique, in French and English; the diagnostic among the settings`.
L'assertion de l'ancienne ligne 17 attend exactement :

```ts
["mode-foot", "mode-plane", "mode-ship", "mode-free"]
```

`DRAWERS.modes.items` dans `src/ui/pausemenu.ts` contient désormais :

```ts
["mode-foot", "mode-plane", "mode-ship", "mode-airport", "mode-free"]
```

Le mode Aéroport a été ajouté pendant la refonte UI, avant le commit documentaire `4bf20b50f`.
La liste attendue n'a pas suivi. Le même échec a été reproduit localement, seul puis dans la suite complète :
**3 529 réussites, 2 496 tests ignorés, 1 échec** sur le parent documentaire.
Les contrôles statiques du pre-push avaient réussi : ils ne lancent pas la suite unitaire, qui échoue ensuite en CI.

Sam indique que l'autre session UI est en pause et demande de suspendre temporairement ce test pour débloquer la CI.
Session concernée : [Cartographier l’interface de jeu](t3-thread://v2/e917f428-afa8-4744-8255-916fe53a87c8/b04ffb14-6dca-4734-8cf3-c0b2d2c218ff).

## Ce qui a été fait, et la couverture perdue

Seul ce bloc est passé de `test(...)` à **`test.skip(...)`**. Son corps et son attente obsolète restent visibles,
avec un commentaire `TEMPORARY` qui pointe ici. Les trois autres tests du fichier restent actifs.
Aucun changement du menu, du mode Aéroport, du workflow CI ou des hooks ; aucun autre test désactivé.

**Le bloc entier est ignoré**, donc les garanties suivantes ne sont plus vérifiées par ce bloc :

- unicité des identifiants des entrées entre tous les tiroirs ;
- présence des textes FR/EN et des titres/indications des tiroirs ;
- au moins trois entrées par tiroir ;
- présence de `graphics-diagnostic` dans les réglages ;
- liste et ordre exacts des entrées du tiroir Modes ;
- nombre de tiroirs égal à cinq.

Une CI verte avec ce `skip` ne démontre pas ces garanties. Cette suspension n'est pas une résolution du défaut.

## Comment réactiver et régler correctement

1. Lire `src/ui/pausemenu.ts` (`DRAWERS`), les actions de `src/ui/pause.ts`, le menu titre et la taxonomie
   `UNIFIED_MODES` dans `src/game/modes.ts`. Elle compte six modes ; elle n'est pas directement la liste des cinq entrées
   du tiroir Pause. Vérifier ce contrat et l'ordre prévu, plutôt que copier aveuglément une des listes.
2. Si les cinq entrées actuelles sont bien le contrat voulu, **ajouter `mode-airport` entre `mode-ship` et `mode-free`
   dans l'attente explicite du test**. Si le contrat doit encore évoluer, adapter les attentes selon les décisions UI.
   Ne pas supprimer le mode Aéroport du produit pour faire passer l'ancienne assertion, ni calculer l'attente depuis
   `DRAWERS` lui-même : le test ne détecterait plus une entrée manquante.
3. Envisager de séparer l'assertion sur les modes des autres invariants, pour qu'un prochain changement de modes
   ne conduise pas à suspendre aussi l'unicité et les traductions.
4. Remplacer **`test.skip` par `test`**, retirer le commentaire de suspension et vérifier :

   ```sh
   bun test tests/pause-menu.test.ts
   bun test tests/ui-graph.test.ts tests/ui-graph-target.test.ts tests/ui-core-actions.test.ts
   bun run check && bun test
   ```

   Le premier fichier doit alors afficher **4 réussites, 0 échec, 0 test ignoré** si sa structure est conservée.
   Vérifier aussi les contrôles de la nouvelle révision en CI.
5. Marquer cette note comme résolue avec le commit de réactivation, mettre à jour l'entrée de
   `PROBLEMES-A-REGLER.md` et le journal ; conserver la note comme historique, sans masquer le contournement.

## Validation de la suspension

`bun test tests/pause-menu.test.ts` : **3 réussites, 1 test ignoré, 0 échec, 25 assertions** après suspension.
Vérification complète locale avec les paramètres CI : `bun run check` **réussi** (96/96 shaders compilés), puis
`bun test --parallel --timeout 30000 --reporter=junit --reporter-outfile=...` :
**3 529 réussites, 2 497 tests ignorés, 0 échec**, 6 026 tests dans 1 353 fichiers, 414,46 s sur ce Mac.
Le nombre de tests ignorés augmente d'exactement un par rapport au parent ; les tests réussis restent 3 529.
## Résultat distant de la suspension et incident Crew distinct

Le commit [`2231ecccc`](https://github.com/TheSamLePirate/black-hole-gpu/commit/2231eccccc4284f9c0c8c2539f58bedb9b420fc2)
contient explicitement `TEMPORARILY` dans son titre et explique la suspension dans son corps.
La [CI correspondante](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/47669286969)
confirme que le bloc Pause est ignoré, mais **échoue sur un autre test**, `tests/crew-posts.test.ts` :
`a pilot who holds the ground's orders: the console sends at once (he waits the light's time himself)`.
Le runner mesure **171,49 ms** entre deux lectures de `performance.now()`, pour un seuil `< 15 ms`.
Résultat Linux de ce run : **3 509 réussites, 2 476 ignorés, 1 échec** (5 986 tests / 1 313 fichiers).
Ces chiffres distants sont distincts de ceux de la suite locale ci-dessus.

Sam autorise ensuite explicitement la stabilisation de ce second test, sans toucher au produit ni ajouter de `skip`.
Dans `CrewActions.send`, le pilote qui prend en charge le délai reçoit la commande dans le même appel synchrone.
Le test vérifie donc sa présence **immédiatement après `send`, avant tout `await`**, puis le destinataire, l'action et
ses arguments ; le seuil mural de 15 ms et le sommeil de 20 ms sont supprimés. La partie qui vérifie le délai pour
un ancien pilote reste inchangée. **Le test Crew reste actif ; seul le bloc Pause est temporairement ignoré.**

Validation ciblée après cette stabilisation : les deux fichiers donnent **6 réussites, 1 ignoré, 0 échec, 40 assertions**.
Témoin avec défaut injecté uniquement dans un processus de test (préchargement temporaire qui enveloppe `send` dans
`setTimeout(..., 0)`) : le test Crew échoue sur la commande encore absente, comme attendu. Cela vérifie que la nouvelle
assertion détecte une commande différée, plutôt que simplement élargir une tolérance de temps.
Après stabilisation Crew : `bun run check` réussi (96/96 shaders compilés) puis suite complète avec les paramètres CI :
**3 529 réussites, 2 497 ignorés, 0 échec**, 6 026 tests / 1 353 fichiers en 326,88 s sur ce Mac.
Aucun test ignoré supplémentaire pour Crew.

La [CI de `3a182e514`](https://github.com/TheSamLePirate/black-hole-gpu/actions/runs/47671994178)
confirme ensuite **3 510 réussites, 2 476 ignorés, 0 échec** sur Linux (5 986 tests / 1 313 fichiers).
Le job principal, le build et le smoke test réussissent. Le workflow complet échoue plus loin, à l'assemblage du site :
**988 Mo au-dessus du plafond de 900 Mo**. Ce défaut de poids des médias est distinct des deux incidents de test ;
les copies web sont recompressées dans un lot documentaire, sans changer le plafond ni les tests.
