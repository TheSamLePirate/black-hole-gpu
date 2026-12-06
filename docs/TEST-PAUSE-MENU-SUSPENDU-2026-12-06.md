# Test du menu Pause temporairement suspendu — 6 décembre 2026

**État : contournement temporaire demandé explicitement par Sam le 6 décembre 2026. Le problème de contrat de test
n'est pas corrigé. Réactiver ce test dès la reprise du chantier UI.**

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
Le résultat de la nouvelle CI reste à constater ; ne pas confondre « l'échec connu est ignoré » et « toute la CI est verte ».
